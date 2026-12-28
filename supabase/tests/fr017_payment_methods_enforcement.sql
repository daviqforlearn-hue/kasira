-- FR-017 accepted payment methods are enforced by checkout RPCs, not only by UI controls.
-- Staging SQL Editor/service role only. All fixtures are rolled back.
begin;
do $test$
declare
  v_owner uuid := '31800000-0000-4000-8000-000000000001';
  v_store uuid;
  v_product uuid;
  v_pending uuid;
  v_rejected boolean := false;
begin
  insert into auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data)
  values(v_owner,'authenticated','authenticated','fr017-payment@example.invalid','',now(),'{}'::jsonb,
    '{"account_type":"pemilik","nama_toko":"Toko QRIS","alamat_toko":"Jl. QRIS","payment_methods":["qris"]}'::jsonb);
  select id into v_store from public.stores where owner_id=v_owner;
  insert into public.products(store_id,sku,name,price,cost,stock,active)
  values(v_store,'FR017-QRIS','Produk QRIS',1000,500,3,true) returning id into v_product;

  perform set_config('request.jwt.claim.sub',v_owner::text,true);
  execute 'set local role authenticated';
  perform public.open_cashier_shift(v_store,100000);

  v_rejected:=false;
  begin
    perform public.create_sale(
      jsonb_build_array(jsonb_build_object('product_id',v_product,'qty',1)),
      1000,'tunai',v_store,'31800000-0000-4000-8000-000000000011',null
    );
  exception when raise_exception then v_rejected:=true;
  end;
  if not v_rejected then raise exception 'Direct checkout accepted a payment method disabled by the store'; end if;

  v_pending:=public.create_pending_sale(
    jsonb_build_array(jsonb_build_object('product_id',v_product,'qty',1)),
    v_store,'31800000-0000-4000-8000-000000000012',null
  );
  v_rejected:=false;
  begin
    perform public.confirm_pending_sale(v_pending,1000,'tunai',true);
  exception when raise_exception then v_rejected:=true;
  end;
  if not v_rejected then raise exception 'Pending checkout accepted a payment method disabled by the store'; end if;

  perform public.confirm_pending_sale(v_pending,1000,'qris',true);
  if not exists(select 1 from public.sales where id=v_pending and status='selesai' and method='qris') then
    raise exception 'Enabled QRIS payment could not complete the pending sale';
  end if;
end;
$test$;
rollback;
