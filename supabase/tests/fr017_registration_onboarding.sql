-- FR-017 owner registration creates a complete store profile; customer signup stays isolated.
-- Staging SQL Editor/service role only. Fixtures are rolled back.
begin;
do $test$
declare
  v_owner uuid := '31700000-0000-4000-8000-000000000001';
  v_customer uuid := '31700000-0000-4000-8000-000000000002';
  v_store public.stores%rowtype;
begin
  insert into auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data)
  values
    (v_owner,'authenticated','authenticated','fr017-owner@example.invalid','',now(),'{}'::jsonb,
     '{"account_type":"pemilik","nama_toko":"Toko FR017","alamat_toko":"Jl. Uji No. 17","payment_methods":["tunai","qris"]}'::jsonb),
    (v_customer,'authenticated','authenticated','fr017-customer@example.invalid','',now(),'{}'::jsonb,
     '{"account_type":"pelanggan"}'::jsonb);

  select * into v_store from public.stores where owner_id=v_owner;
  if v_store.id is null then raise exception 'Owner signup did not create a store'; end if;
  if v_store.name <> 'Toko FR017' or v_store.address <> 'Jl. Uji No. 17' then
    raise exception 'Owner store name/address was not saved';
  end if;
  if v_store.payment_methods <> array['tunai','qris']::text[] then
    raise exception 'Owner payment methods were not saved: %',v_store.payment_methods;
  end if;
  if exists(select 1 from public.stores where owner_id=v_customer) then
    raise exception 'Customer signup unexpectedly created an owner store';
  end if;
end;
$test$;
rollback;
