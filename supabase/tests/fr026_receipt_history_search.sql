-- FR-026 / S06 receipt lookup: short receipt prefix, status, WIB time range and RLS.
-- All fixtures are rolled back.
begin;
do $test$
declare
  v_user uuid:=gen_random_uuid();
  v_store uuid;
  v_branch uuid;
  v_sale uuid;
  v_pending uuid;
  v_prefix text;
  v_count integer;
begin
  insert into auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
  values(v_user,'authenticated','authenticated','fr026-'||replace(v_user::text,'-','')||'@kasira.test','',now(),'{}',
    jsonb_build_object('account_type','pemilik','nama_toko','FR026 Receipt Search','alamat_toko','Alamat uji','payment_methods',jsonb_build_array('tunai')),now(),now());
  select id into v_store from public.stores where owner_id=v_user;
  select id into v_branch from public.store_branches where store_id=v_store and is_primary;
  if v_store is null or v_branch is null then raise exception 'Owner onboarding fixture failed'; end if;

  perform set_config('request.jwt.claim.sub',v_user::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',v_user::text,'role','authenticated')::text,true);

  insert into public.sales(store_id,branch_id,cashier_id,total,paid,change_amount,method,status,subtotal)
  values(v_store,v_branch,v_user,12500,15000,2500,'tunai','selesai',12500)
  returning id into v_sale;
  insert into public.sales(store_id,branch_id,cashier_id,total,paid,change_amount,method,status,subtotal)
  values(v_store,v_branch,v_user,5000,0,0,'tunai','menunggu_batal',5000)
  returning id into v_pending;
  v_prefix:=left(upper(replace(v_sale::text,'-','')),8);

  select count(*) into v_count from public.search_sale_history(v_store,v_branch,v_prefix,null,now()-interval '1 day',now()+interval '1 day',100,0);
  if v_count<>1 then raise exception 'Short receipt search returned %, expected 1',v_count; end if;

  select count(*) into v_count from public.search_sale_history(v_store,v_branch,null,'menunggu_batal',now()-interval '1 day',now()+interval '1 day',100,0);
  if v_count<>1 then raise exception 'Status filter returned %, expected 1',v_count; end if;

  select count(*) into v_count from public.search_sale_history(v_store,v_branch,null,'selesai',now()+interval '1 day',now()+interval '2 days',100,0);
  if v_count<>0 then raise exception 'Date filter leaked out-of-range sales'; end if;

  select count(*) into v_count from public.search_sale_history(gen_random_uuid(),gen_random_uuid(),null,null,null,null,100,0);
  if v_count<>0 then raise exception 'Cross-tenant search returned data'; end if;

  if has_function_privilege('anon','public.search_sale_history(uuid,uuid,text,text,timestamp with time zone,timestamp with time zone,integer,integer)','EXECUTE') then
    raise exception 'Anon must not execute receipt history search';
  end if;
end;
$test$;
rollback;
