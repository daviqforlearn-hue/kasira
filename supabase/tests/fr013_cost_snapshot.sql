-- FR-013 acceptance: historical cost is captured at checkout time.
-- Run on Staging with service-role SQL access. All fixtures are rolled back.
begin;

do $fr013$
declare
  v_user uuid := gen_random_uuid();
  v_store uuid;
  v_product uuid;
  v_sale uuid;
  v_pending uuid;
  v_cost numeric(14,2);
  v_sale_item uuid;
begin
  perform set_config('request.jwt.claim.sub', v_user::text, true);

  insert into auth.users(
    id,aud,role,email,encrypted_password,email_confirmed_at,
    raw_app_meta_data,raw_user_meta_data,created_at,updated_at
  ) values (
    v_user,'authenticated','authenticated',
    'fr013-'||v_user||'@example.invalid','',now(),'{}'::jsonb,
    '{"account_type":"pemilik","nama_toko":"FR013 Cost Snapshot"}'::jsonb,now(),now()
  );

  select id into v_store from public.stores where owner_id=v_user;
  if v_store is null then raise exception 'Owner signup did not create a store'; end if;

  insert into public.products(store_id,sku,name,price,cost,stock,min_stock,active)
  values(v_store,'FR013-'||substr(v_user::text,1,8),'FR013 Product',12000,5000,20,0,true)
  returning id into v_product;

  insert into public.cashier_shifts(store_id,cashier_id,cashier_email,opening_cash,status)
  values(v_store,v_user,'fr013@example.invalid',0,'open');

  v_sale := public.create_sale(
    jsonb_build_array(jsonb_build_object('product_id',v_product,'qty',2)),
    24000,'tunai',v_store,gen_random_uuid(),null
  );

  select id,cost_snapshot into v_sale_item,v_cost
  from public.sale_items where sale_id=v_sale;
  if v_cost is distinct from 5000::numeric then
    raise exception 'Immediate sale did not snapshot cost 5000: %',v_cost;
  end if;

  update public.products set cost=6000 where id=v_product;
  select cost_snapshot into v_cost from public.sale_items where id=v_sale_item;
  if v_cost is distinct from 5000::numeric then
    raise exception 'Historical cost changed after product cost update: %',v_cost;
  end if;

  v_pending := public.create_pending_sale(
    jsonb_build_array(jsonb_build_object('product_id',v_product,'qty',1)),
    v_store,gen_random_uuid(),null
  );
  select cost_snapshot into v_cost from public.sale_items where sale_id=v_pending;
  if v_cost is distinct from 6000::numeric then
    raise exception 'Pending sale did not snapshot current cost 6000: %',v_cost;
  end if;

  update public.products set cost=7000 where id=v_product;
  select cost_snapshot into v_cost from public.sale_items where sale_id=v_pending;
  if v_cost is distinct from 6000::numeric then
    raise exception 'Pending sale cost snapshot changed after product cost update: %',v_cost;
  end if;

  if not exists (
    select 1 from information_schema.columns
    where table_schema='public' and table_name='sale_items'
      and column_name='cost_snapshot' and is_nullable='YES'
  ) then
    raise exception 'Legacy-compatible nullable cost_snapshot column is missing';
  end if;
end;
$fr013$;

rollback;
