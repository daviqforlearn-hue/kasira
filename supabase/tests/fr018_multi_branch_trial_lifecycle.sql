-- FR-018: trial provisioning, non-destructive expiry and paid-plan restoration.
-- All fixtures are rolled back; safe for Staging.
begin;
do $fr018$
declare
  v_owner uuid:=gen_random_uuid();
  v_cashier1 uuid:=gen_random_uuid();
  v_cashier2 uuid:=gen_random_uuid();
  v_store uuid;
  v_primary uuid;
  v_extra uuid;
  v_product uuid;
  v_result integer;
  v_signature text;
  v_definition text;
  v_expire_position integer;
  v_plan_position integer;
  v_auth_position integer;
  v_store_position integer;
begin
  insert into auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
  values(v_owner,'authenticated','authenticated','fr018-owner-'||replace(v_owner::text,'-','')||'@kasira.test','',now(),'{}',
    jsonb_build_object('account_type','pemilik','nama_toko','FR018 Trial Acceptance','alamat_toko','Alamat uji','payment_methods',jsonb_build_array('tunai')),now(),now());

  select id into v_store from public.stores where owner_id=v_owner;
  if v_store is null then raise exception 'Owner signup did not create a store'; end if;
  if not exists(select 1 from public.stores where id=v_store and plan='multi' and trial_status='active'
    and trial_started_at is not null and trial_ends_at-trial_started_at=interval '14 days') then
    raise exception 'New owner did not receive exact 14-day Multi trial';
  end if;

  select id into v_primary from public.store_branches where store_id=v_store and is_primary and active;
  if v_primary is null then raise exception 'Primary branch was not provisioned'; end if;

  perform set_config('request.jwt.claim.sub',v_owner::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',v_owner::text,'role','authenticated')::text,true);
  v_extra:=public.create_store_branch('FR018B','Trial Branch','Alamat cabang uji');

  insert into auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
  values(v_cashier1,'authenticated','authenticated','fr018-cashier1-'||replace(v_cashier1::text,'-','')||'@kasira.test','',now(),'{}','{"staff":"true"}',now(),now()),
        (v_cashier2,'authenticated','authenticated','fr018-cashier2-'||replace(v_cashier2::text,'-','')||'@kasira.test','',now(),'{}','{"staff":"true"}',now(),now());
  insert into public.store_members(store_id,user_id,email,role,active,created_at)
  values(v_store,v_cashier1,'fr018-cashier1@kasira.test','kasir',true,now()-interval '2 minutes'),
        (v_store,v_cashier2,'fr018-cashier2@kasira.test','kasir',true,now()-interval '1 minute');
  insert into public.branch_members(branch_id,store_id,user_id,role,active)
  values(v_primary,v_store,v_cashier1,'kasir',true),(v_extra,v_store,v_cashier2,'kasir',true)
  on conflict(branch_id,user_id) do update set active=true;

  insert into public.products(store_id,branch_id,sku,name,price,cost,stock)
  values(v_store,v_extra,'FR018-PROD','Retained product',100,50,7) returning id into v_product;

  update public.stores set trial_started_at=now()-interval '15 days',trial_ends_at=now()-interval '1 second'
  where id=v_store;
  v_result:=private.expire_store_trials();
  if v_result<1 then raise exception 'Expired trial was not processed'; end if;

  if not exists(select 1 from public.stores where id=v_store and plan='gratis' and trial_status='expired') then
    raise exception 'Expired trial did not return to Free';
  end if;
  if not exists(select 1 from public.store_branches where id=v_primary and active and is_primary) then
    raise exception 'Primary branch must remain active';
  end if;
  if not exists(select 1 from public.store_branches where id=v_extra and not active and trial_deactivated_at is not null) then
    raise exception 'Additional branch was not paused with restoration marker';
  end if;
  if not exists(select 1 from public.products where id=v_product and store_id=v_store and branch_id=v_extra and stock=7) then
    raise exception 'Expiry must retain branch products and stock data';
  end if;
  if (select count(*) from public.store_members where store_id=v_store and role='kasir' and active)<>1 then
    raise exception 'Free plan must retain exactly one active cashier';
  end if;
  if not exists(select 1 from public.store_members where store_id=v_store and user_id=v_cashier2 and not active and trial_deactivated_at is not null) then
    raise exception 'Excess cashier was not paused with restoration marker';
  end if;
  if not exists(select 1 from public.branch_members where branch_id=v_primary and user_id=v_cashier1 and active) then
    raise exception 'Primary cashier assignment should remain active';
  end if;
  if not exists(select 1 from public.branch_members where branch_id=v_extra and user_id=v_cashier2 and not active and trial_deactivated_at is not null) then
    raise exception 'Additional branch assignment was not paused';
  end if;

  begin
    perform public.create_store_branch('FR018C','Should be blocked','');
    raise exception 'Expired trial was allowed to create another branch';
  exception when others then
    if sqlerrm='Expired trial was allowed to create another branch' then raise; end if;
  end;

  update public.stores set plan='toko' where id=v_store;
  if not exists(select 1 from public.stores where id=v_store and plan='toko' and trial_status='converted') then
    raise exception 'Toko upgrade did not mark trial converted';
  end if;
  if not exists(select 1 from public.store_branches where id=v_extra and not active and trial_deactivated_at is not null) then
    raise exception 'Toko upgrade must keep extra branches paused';
  end if;
  if (select count(*) from public.store_members where store_id=v_store and role='kasir' and active)<>2 then
    raise exception 'Toko upgrade did not restore unlimited cashier accounts';
  end if;
  if not exists(select 1 from public.branch_members where branch_id=v_primary and user_id=v_cashier1 and active) then
    raise exception 'Toko upgrade did not restore primary branch assignment';
  end if;

  update public.stores set plan='multi' where id=v_store;
  if not exists(select 1 from public.store_branches where id=v_extra and active and trial_deactivated_at is null) then
    raise exception 'Multi upgrade did not restore additional branch';
  end if;
  if not exists(select 1 from public.store_members where store_id=v_store and user_id=v_cashier2 and active and trial_deactivated_at is null) then
    raise exception 'Multi upgrade did not restore paused cashier';
  end if;
  if not exists(select 1 from public.branch_members where branch_id=v_extra and user_id=v_cashier2 and active and trial_deactivated_at is null) then
    raise exception 'Multi upgrade did not restore paused branch assignment';
  end if;
  perform public.create_store_branch('FR018C','Restored Multi Branch','');
  if not exists(select 1 from public.store_branches where store_id=v_store and code='FR018C' and active) then
    raise exception 'Paid Multi account could not create a branch after restoration';
  end if;

  update public.stores set plan='gratis' where id=v_store;
  if (select count(*) from public.store_members where store_id=v_store and role='kasir' and active)<>1 then
    raise exception 'Manual downgrade to Free did not enforce one cashier';
  end if;
  if exists(select 1 from public.store_branches where id=v_extra and active) then
    raise exception 'Manual downgrade to Free left an extra branch active';
  end if;

  update public.stores set plan='toko' where id=v_store;
  if (select count(*) from public.store_members where store_id=v_store and role='kasir' and active)<>2 then
    raise exception 'Upgrade to Toko did not restore cashier accounts';
  end if;
  if exists(select 1 from public.store_branches where id=v_extra and active) then
    raise exception 'Toko plan incorrectly reactivated an extra branch';
  end if;

  update public.stores set plan='multi' where id=v_store;
  if not exists(select 1 from public.store_branches where id=v_extra and active) then
    raise exception 'Upgrade from Toko to Multi did not restore extra branch';
  end if;
  if not exists(select 1 from public.branch_members where branch_id=v_extra and user_id=v_cashier2 and active) then
    raise exception 'Upgrade from Toko to Multi did not restore branch assignment';
  end if;

  if not exists(select 1 from cron.job where jobname='kasira-expire-store-trials') then
    raise exception 'Trial expiry cron job is not installed';
  end if;

  foreach v_signature in array array[
    'public.create_sale(jsonb,numeric,text,uuid,uuid,uuid)',
    'public.create_pending_sale(jsonb,uuid,uuid,uuid)'
  ] loop
    v_definition:=lower(pg_get_functiondef(v_signature::regprocedure));
    v_expire_position:=position('perform private.expire_store_trials()' in v_definition);
    v_auth_position:=position('if auth.uid() is null' in v_definition);
    v_store_position:=position('if p_store_id is null' in v_definition);
    v_plan_position:=position('select plan into v_plan' in v_definition);
    if v_expire_position=0
       or v_auth_position=0 or v_store_position=0
       or v_expire_position<v_auth_position or v_expire_position<v_store_position
       or (v_plan_position>0 and v_expire_position>v_plan_position) then
      raise exception 'Checkout must authenticate and authorize the store before synchronous trial expiry, and expire before plan limits: %',v_signature;
    end if;
  end loop;
end;
$fr018$;
rollback;
