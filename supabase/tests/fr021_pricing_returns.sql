-- Run against Staging with the SQL editor/service role.
-- The transaction is rolled back; no fixture accounts or transactions remain.
begin;

do $fr021$
declare
  v_user uuid := gen_random_uuid();
  v_user_two uuid := gen_random_uuid();
  v_store uuid;
  v_store_two uuid;
  v_product_two uuid;
  v_customer uuid;
  v_product uuid;
  v_sale uuid;
  v_sale_retry uuid;
  v_pending uuid;
  v_pending_retry uuid;
  v_sale_item uuid;
  v_return_one uuid;
  v_return_two uuid;
  v_request uuid := gen_random_uuid();
  v_pending_request uuid := gen_random_uuid();
  v_total numeric(14,2);
  v_subtotal numeric(14,2);
  v_discount numeric(14,2);
  v_tax numeric(14,2);
  v_rounding numeric(14,2);
  v_refund_total numeric(14,2);
  v_merchandise_total numeric(14,2);
begin
  perform set_config('request.jwt.claim.sub', v_user::text, true);

  insert into auth.users(
    id,aud,role,email,encrypted_password,email_confirmed_at,
    raw_app_meta_data,raw_user_meta_data,created_at,updated_at
  ) values (
    v_user,'authenticated','authenticated',
    'fr021-'||v_user||'@example.invalid','',now(),'{}'::jsonb,
    '{"account_type":"pemilik","nama_toko":"FR021 Acceptance"}'::jsonb,now(),now()
  );

  select id into v_store from public.stores where owner_id=v_user;
  if v_store is null then raise exception 'Owner signup did not create a store'; end if;
  update public.stores set payment_methods=array['tunai','transfer']::text[] where id=v_store;

  update public.stores
  set tax_enabled=true,tax_rate=11,rounding_increment=100,rounding_mode='nearest'
  where id=v_store;

  insert into public.customers(store_id,name,member_code,discount_percent)
  values(v_store,'FR021 Member','FR021-'||substr(v_user::text,1,8),10)
  returning id into v_customer;

  insert into public.products(store_id,sku,name,price,cost,stock,min_stock,active)
  values(v_store,'FR021-'||substr(v_user::text,1,8),'FR021 Product',12345,5000,100,0,true)
  returning id into v_product;

  insert into public.cashier_shifts(store_id,cashier_id,cashier_email,opening_cash,status)
  values(v_store,v_user,'fr021@example.invalid',0,'open');

  -- 10% member discount, then 11% tax, nearest 100.
  v_sale := public.create_sale(
    jsonb_build_array(jsonb_build_object('product_id',v_product,'qty',1)),
    15000,'tunai',v_store,v_request,v_customer
  );
  select subtotal,discount_amount,tax_amount,rounding_adjustment,total
  into v_subtotal,v_discount,v_tax,v_rounding,v_total
  from public.sales where id=v_sale;
  if (v_subtotal,v_discount,v_tax,v_rounding,v_total)
     is distinct from (12345::numeric,1234.50::numeric,1222.16::numeric,-32.66::numeric,12300::numeric) then
    raise exception 'Immediate pricing mismatch: %, %, %, %, %',v_subtotal,v_discount,v_tax,v_rounding,v_total;
  end if;

  -- An idempotent retry must still return the original sale if the member is later deactivated.
  update public.customers set active=false where id=v_customer;
  v_sale_retry := public.create_sale(
    jsonb_build_array(jsonb_build_object('product_id',v_product,'qty',1)),
    15000,'tunai',v_store,v_request,v_customer
  );
  if v_sale_retry is distinct from v_sale then raise exception 'Immediate checkout idempotency failed'; end if;
  update public.customers set active=true where id=v_customer;

  -- Pending payment snapshots the same pricing; rounding up is server-authoritative.
  update public.stores set rounding_mode='up' where id=v_store;
  v_pending := public.create_pending_sale(
    jsonb_build_array(jsonb_build_object('product_id',v_product,'qty',1)),
    v_store,v_pending_request,v_customer
  );
  select total into v_total from public.sales where id=v_pending;
  if v_total <> 12400 then raise exception 'Pending rounding-up mismatch: %',v_total; end if;

  update public.customers set active=false where id=v_customer;
  v_pending_retry := public.create_pending_sale(
    jsonb_build_array(jsonb_build_object('product_id',v_product,'qty',1)),
    v_store,v_pending_request,v_customer
  );
  if v_pending_retry is distinct from v_pending then raise exception 'Pending checkout idempotency failed'; end if;
  update public.customers set active=true where id=v_customer;

  perform public.confirm_pending_sale(v_pending,12400,'transfer',true);
  if not exists (
    select 1 from public.sales
    where id=v_pending and status='selesai' and paid=12400 and total=12400 and paid_at is not null
  ) then raise exception 'Pending payment confirmation mismatch'; end if;

  update public.stores set rounding_mode='down' where id=v_store;
  v_sale := public.create_sale(
    jsonb_build_array(jsonb_build_object('product_id',v_product,'qty',1)),
    15000,'tunai',v_store,gen_random_uuid(),v_customer
  );
  select total into v_total from public.sales where id=v_sale;
  if v_total <> 12300 then raise exception 'Rounding-down mismatch: %',v_total; end if;

  -- Partial refunds must reconcile to the amount actually paid while product revenue
  -- remains net of member discount and excludes tax/rounding.
  update public.stores set rounding_mode='nearest' where id=v_store;
  v_sale := public.create_sale(
    jsonb_build_array(jsonb_build_object('product_id',v_product,'qty',2)),
    25000,'tunai',v_store,gen_random_uuid(),v_customer
  );
  select id into v_sale_item from public.sale_items where sale_id=v_sale;
  select total into v_total from public.sales where id=v_sale;
  if v_total <> 24700 then raise exception 'Return fixture sale total mismatch: %',v_total; end if;

  v_return_one := public.request_sale_return(
    v_sale,jsonb_build_array(jsonb_build_object('sale_item_id',v_sale_item,'quantity',1,'condition','layak_jual')),
    'FR021 partial return one'
  );
  v_return_two := public.request_sale_return(
    v_sale,jsonb_build_array(jsonb_build_object('sale_item_id',v_sale_item,'quantity',1,'condition','layak_jual')),
    'FR021 partial return two'
  );
  select sum(refund_amount) into v_refund_total
  from public.sale_returns where id in (v_return_one,v_return_two);
  select sum(subtotal) into v_merchandise_total
  from public.sale_return_items where sale_return_id in (v_return_one,v_return_two);
  if v_refund_total <> v_total then
    raise exception 'Refunds do not reconcile to sale total: refund %, total %',v_refund_total,v_total;
  end if;
  if v_merchandise_total <> 22221 then
    raise exception 'Returned merchandise value should be 22221, got %',v_merchandise_total;
  end if;

  -- Invalid or cross-store member IDs must not be accepted.
  begin
    perform public.create_sale(
      jsonb_build_array(jsonb_build_object('product_id',v_product,'qty',1)),
      15000,'tunai',v_store,gen_random_uuid(),gen_random_uuid()
    );
    raise exception 'Invalid member should have been rejected';
  exception when others then
    if sqlerrm = 'Invalid member should have been rejected' then raise; end if;
  end;

  -- The same authenticated cashier can be a member of a second store. Reusing
  -- an idempotency key across tenants must be rejected, never return the first store's sale.
  insert into auth.users(
    id,aud,role,email,encrypted_password,email_confirmed_at,
    raw_app_meta_data,raw_user_meta_data,created_at,updated_at
  ) values (
    v_user_two,'authenticated','authenticated',
    'fr021-second-'||v_user_two||'@example.invalid','',now(),'{}'::jsonb,
    '{"account_type":"pemilik","nama_toko":"FR021 Second Store"}'::jsonb,now(),now()
  );
  select id into v_store_two from public.stores where owner_id=v_user_two;
  insert into public.store_members(store_id,user_id,email,role,active)
  values(v_store_two,v_user,'fr021-second-store@example.invalid','kasir',true);
  insert into public.products(store_id,sku,name,price,cost,stock,min_stock,active)
  values(v_store_two,'FR021-SECOND-'||substr(v_user::text,1,8),'Second Store Product',1000,500,10,0,true)
  returning id into v_product_two;

  begin
    perform public.create_sale(
      jsonb_build_array(jsonb_build_object('product_id',v_product_two,'qty',1)),
      15000,'tunai',v_store_two,v_request,null
    );
    raise exception 'Cross-store immediate idempotency should have been rejected';
  exception when others then
    if sqlerrm = 'Cross-store immediate idempotency should have been rejected' then raise; end if;
  end;

  begin
    perform public.create_pending_sale(
      jsonb_build_array(jsonb_build_object('product_id',v_product_two,'qty',1)),
      v_store_two,v_pending_request,null
    );
    raise exception 'Cross-store pending idempotency should have been rejected';
  exception when others then
    if sqlerrm = 'Cross-store pending idempotency should have been rejected' then raise; end if;
  end;
end;
$fr021$;

rollback;
