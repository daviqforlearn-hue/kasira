-- FR-010 acceptance: expiry releases reserved stock exactly once.
-- Run against Staging with SQL Editor/service role. Fixtures are rolled back.
begin;

do $fr010$
declare
  v_user uuid := gen_random_uuid();
  v_store uuid;
  v_product uuid;
  v_sale uuid;
  v_stock_before integer;
  v_stock_after integer;
  v_status text;
  v_released integer;
  v_movement_count integer;
begin
  perform set_config('request.jwt.claim.sub', v_user::text, true);

  insert into auth.users(
    id,aud,role,email,encrypted_password,email_confirmed_at,
    raw_app_meta_data,raw_user_meta_data,created_at,updated_at
  ) values (
    v_user,'authenticated','authenticated',
    'fr010-expiry-'||v_user||'@example.invalid','',now(),'{}'::jsonb,
    '{"account_type":"pemilik","nama_toko":"FR010 Expiry Acceptance"}'::jsonb,now(),now()
  );

  select id into v_store from public.stores where owner_id=v_user;
  if v_store is null then raise exception 'Owner signup did not create a store'; end if;

  insert into public.cashier_shifts(store_id,cashier_id,cashier_email,opening_cash,status)
  values(v_store,v_user,'fr010@example.invalid',0,'open');

  insert into public.products(store_id,sku,name,price,cost,stock,min_stock,active)
  values(v_store,'FR010-'||substr(v_user::text,1,8),'FR010 Expiry Product',1000,500,10,0,true)
  returning id into v_product;

  v_sale := public.create_pending_sale(
    jsonb_build_array(jsonb_build_object('product_id',v_product,'qty',3)),
    v_store,gen_random_uuid(),null
  );

  select stock into v_stock_before from public.products where id=v_product;
  if v_stock_before <> 7 then
    raise exception 'Reservation should reduce stock to 7, got %',v_stock_before;
  end if;

  update public.sales set expires_at=now()-interval '1 second' where id=v_sale;
  v_released := public.expire_pending_sales();

  select status into v_status from public.sales where id=v_sale;
  select stock into v_stock_after from public.products where id=v_product;
  select count(*) into v_movement_count from public.inventory_movements
  where reference_id=v_sale and movement_type='reservation_release'
    and product_id=v_product and quantity=3 and stock_before=7 and stock_after=10;

  if v_released <> 1 then raise exception 'Expected one expired sale, got %',v_released; end if;
  if v_status <> 'dibatalkan' then raise exception 'Expired sale status mismatch: %',v_status; end if;
  if v_stock_after <> 10 then raise exception 'Stock was not restored: %',v_stock_after; end if;
  if v_movement_count <> 1 then raise exception 'Reservation release ledger row missing or duplicated: %',v_movement_count; end if;

  -- A second execution must not release the same reservation twice.
  v_released := public.expire_pending_sales();
  select stock into v_stock_after from public.products where id=v_product;
  select count(*) into v_movement_count from public.inventory_movements
  where reference_id=v_sale and movement_type='reservation_release' and product_id=v_product;
  if v_released <> 0 or v_stock_after <> 10 or v_movement_count <> 1 then
    raise exception 'Expiry is not idempotent: count %, stock %, movements %',v_released,v_stock_after,v_movement_count;
  end if;
end;
$fr010$;

rollback;
