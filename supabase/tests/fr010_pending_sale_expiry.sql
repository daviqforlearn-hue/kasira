-- Run against Staging with the SQL editor/service role.
-- All fixture data is rolled back after the acceptance test.
begin;

do $fr010$
declare
  v_user uuid := gen_random_uuid();
  v_store uuid;
  v_product uuid;
  v_sale uuid;
  v_expired integer;
  v_stock integer;
  v_status text;
  v_release_count integer;
begin
  perform set_config('request.jwt.claim.sub', v_user::text, true);

  insert into auth.users(
    id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at
  ) values (
    v_user, 'authenticated', 'authenticated',
    'fr010-' || v_user || '@example.invalid', '', now(), '{}'::jsonb,
    '{"account_type":"pemilik","nama_toko":"FR010 Expiry Acceptance"}'::jsonb,
    now(), now()
  );

  select id into v_store from public.stores where owner_id = v_user;
  if v_store is null then raise exception 'Owner signup did not create a store'; end if;

  insert into public.products(store_id, sku, name, price, cost, stock, min_stock, active)
  values (v_store, 'FR010-' || substr(v_user::text,1,8), 'FR010 Product', 1000, 500, 10, 0, true)
  returning id into v_product;

  insert into public.cashier_shifts(store_id, cashier_id, cashier_email, opening_cash, status)
  values (v_store, v_user, 'fr010@example.invalid', 0, 'open');

  v_sale := public.create_pending_sale(
    jsonb_build_array(jsonb_build_object('product_id', v_product, 'qty', 2)),
    v_store,
    gen_random_uuid(),
    null
  );

  select stock into v_stock from public.products where id = v_product;
  if v_stock <> 8 then raise exception 'Pending sale should reserve two units; stock is %', v_stock; end if;

  update public.sales
  set expires_at = now() - interval '1 minute'
  where id = v_sale and status = 'menunggu_pembayaran';

  v_expired := public.expire_pending_sales();
  if v_expired <> 1 then raise exception 'Expected one expired sale, got %', v_expired; end if;

  select stock into v_stock from public.products where id = v_product;
  select status into v_status from public.sales where id = v_sale;
  select count(*) into v_release_count
  from public.inventory_movements
  where reference_id = v_sale and movement_type = 'reservation_release'
    and quantity = 2 and stock_before = 8 and stock_after = 10;

  if v_stock <> 10 then raise exception 'Expired reservation did not restore stock; got %', v_stock; end if;
  if v_status <> 'dibatalkan' then raise exception 'Expired sale status should be dibatalkan; got %', v_status; end if;
  if v_release_count <> 1 then raise exception 'Missing exact reservation-release ledger row'; end if;

  if public.expire_pending_sales() <> 0 then
    raise exception 'Expired sale was processed more than once';
  end if;
end;
$fr010$;

rollback;
