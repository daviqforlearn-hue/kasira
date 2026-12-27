-- FR-018: new owner trial, expiry downgrade, retained data and branch lock.
-- All fixtures are rolled back; safe for Staging.
begin;
do $fr018$
declare
  v_owner uuid := gen_random_uuid();
  v_store uuid;
  v_primary uuid;
  v_extra uuid;
  v_product uuid;
  v_result integer;
begin
  insert into auth.users(
    id,aud,role,email,encrypted_password,email_confirmed_at,
    raw_app_meta_data,raw_user_meta_data,created_at,updated_at
  )
  values(
    v_owner,'authenticated','authenticated',
    'fr018-owner-'||replace(v_owner::text,'-','')||'@kasira.test',
    '',now(),'{}',
    jsonb_build_object(
      'account_type','pemilik',
      'nama_toko','FR018 Trial Acceptance',
      'alamat_toko','Alamat uji',
      'payment_methods',jsonb_build_array('tunai')
    ),
    now(),now()
  );

  select id into v_store
  from public.stores where owner_id=v_owner;

  if v_store is null then raise exception 'Owner signup did not create a store'; end if;
  if not exists(
    select 1 from public.stores
    where id=v_store and plan='multi' and trial_status='active'
      and trial_started_at is not null
      and trial_ends_at-trial_started_at=interval '14 days'
  ) then raise exception 'New owner did not receive exact 14-day Multi trial'; end if;

  select id into v_primary from public.store_branches
  where store_id=v_store and is_primary and active;
  if v_primary is null then raise exception 'Primary branch was not provisioned'; end if;

  perform set_config('request.jwt.claim.sub',v_owner::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',v_owner::text,'role','authenticated')::text,true);

  v_extra:=public.create_store_branch('FR018B','Trial Branch','Alamat cabang uji');
  insert into public.products(store_id,branch_id,sku,name,price,cost,stock)
  values(v_store,v_extra,'FR018-PROD','Retained product',100,50,7)
  returning id into v_product;

  update public.stores
  set trial_started_at=now()-interval '15 days',\n      trial_ends_at=now()-interval '1 second'
  where id=v_store;

  v_result:=private.expire_store_trials();
  if v_result < 1 then raise exception 'Expired trial was not processed'; end if;

  if not exists(
    select 1 from public.stores
    where id=v_store and plan='gratis' and trial_status='expired'
  ) then raise exception 'Expired trial did not return to Free'; end if;

  if not exists(
    select 1 from public.store_branches
    where id=v_primary and active and is_primary
  ) then raise exception 'Primary branch must remain active'; end if;

  if not exists(
    select 1 from public.store_branches
    where id=v_extra and not active
  ) then raise exception 'Additional branch was not made inactive'; end if;

  if not exists(
    select 1 from public.products
    where id=v_product and store_id=v_store and branch_id=v_extra and stock=7
  ) then raise exception 'Expiry must retain branch products and stock data'; end if;

  begin
    perform public.create_store_branch('FR018C','Should be blocked','');
    raise exception 'Expired trial was allowed to create another branch';
  exception when others then
    if sqlerrm = 'Expired trial was allowed to create another branch' then raise; end if;
  end;

  if exists(
    select 1 from cron.job where jobname='kasira-expire-store-trials'
  ) = false then raise exception 'Trial expiry cron job is not installed'; end if;
end;
$fr018$;
rollback;
