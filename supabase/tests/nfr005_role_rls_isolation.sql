-- NFR-005 role-based tenant isolation after removing permissive branch-wide FOR ALL policies.
-- Fixtures are rolled back. Run as SQL editor/service role.
begin;
do $test$
declare
  v_owner uuid:=gen_random_uuid();
  v_cashier uuid:=gen_random_uuid();
  v_store uuid;
  v_branch uuid;
  v_product uuid;
  v_category uuid;
  v_owner_shift uuid;
  v_cashier_shift uuid;
  v_count integer;
  v_rows integer;
  v_email text;
begin
  v_email:='nfr005-owner-'||replace(v_owner::text,'-','')||'@kasira.test';
  insert into auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
  values(v_owner,'authenticated','authenticated',v_email,'',now(),'{}',
    jsonb_build_object('account_type','pemilik','nama_toko','NFR005 RLS','alamat_toko','Alamat uji','payment_methods',jsonb_build_array('tunai')),now(),now());
  select id into v_store from public.stores where owner_id=v_owner;
  select id into v_branch from public.store_branches where store_id=v_store and is_primary;
  if v_store is null or v_branch is null then raise exception 'Owner onboarding fixture failed'; end if;

  v_email:='nfr005-cashier-'||replace(v_cashier::text,'-','')||'@kasira.test';
  insert into auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
  values(v_cashier,'authenticated','authenticated',v_email,'',now(),'{}','{"staff":true}',now(),now());
  insert into public.store_members(store_id,user_id,email,role,active)
  values(v_store,v_cashier,v_email,'kasir',true);
  insert into public.branch_members(branch_id,store_id,user_id,role,active)
  values(v_branch,v_store,v_cashier,'kasir',true)
  on conflict(branch_id,user_id) do update set active=true,role='kasir';

  insert into public.product_categories(store_id,branch_id,name)
  values(v_store,v_branch,'Kategori NFR005') returning id into v_category;
  insert into public.products(store_id,branch_id,sku,name,price,cost,stock,min_stock,active,track_serials)
  values(v_store,v_branch,'NFR005-SKU','Produk NFR005',10000,5000,1,0,true,true)
  returning id into v_product;
  insert into public.product_serials(store_id,branch_id,product_id,serial_number)
  values(v_store,v_branch,v_product,'NFR005-SERIAL');
  insert into public.inventory_movements(store_id,branch_id,product_id,product_name,user_id,movement_type,quantity,stock_before,stock_after,note)
  values(v_store,v_branch,v_product,'Produk NFR005',v_owner,'purchase',1,0,1,'NFR005 fixture');
  insert into public.activity_logs(store_id,branch_id,user_id,action,detail)
  values(v_store,v_branch,v_owner,'nfr005_fixture','{}');

  insert into public.cashier_shifts(store_id,branch_id,cashier_id,cashier_email,opening_cash,status)
  values(v_store,v_branch,v_owner,'nfr005-owner@kasira.test',0,'open') returning id into v_owner_shift;
  insert into public.cashier_shifts(store_id,branch_id,cashier_id,cashier_email,opening_cash,status)
  values(v_store,v_branch,v_cashier,v_email,0,'open') returning id into v_cashier_shift;
  insert into public.cashier_shift_movements(shift_id,store_id,branch_id,user_id,movement_type,amount,note)
  values(v_owner_shift,v_store,v_branch,v_owner,'cash_in',1000,'owner movement'),
        (v_cashier_shift,v_store,v_branch,v_cashier,'cash_in',500,'cashier movement');

  perform set_config('request.jwt.claim.sub',v_cashier::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',v_cashier::text,'role','authenticated')::text,true);
  set local role authenticated;

  select count(*) into v_count from public.products where id=v_product;
  if v_count<>1 then raise exception 'Cashier must read POS products'; end if;
  select count(*) into v_count from public.product_categories where id=v_category;
  if v_count<>1 then raise exception 'Cashier must read POS categories'; end if;

  select count(*) into v_count from public.activity_logs where store_id=v_store;
  if v_count<>0 then raise exception 'Cashier must not read manager activity logs'; end if;
  select count(*) into v_count from public.inventory_movements where store_id=v_store;
  if v_count<>0 then raise exception 'Cashier must not read manager stock movement history'; end if;
  select count(*) into v_count from public.product_serials where store_id=v_store;
  if v_count<>0 then raise exception 'Cashier must not browse product serial inventory'; end if;

  select count(*) into v_count from public.cashier_shifts where id=v_owner_shift;
  if v_count<>0 then raise exception 'Cashier must not read another cashier shift'; end if;
  select count(*) into v_count from public.cashier_shifts where id=v_cashier_shift;
  if v_count<>1 then raise exception 'Cashier must read their own shift'; end if;
  select count(*) into v_count from public.cashier_shift_movements where shift_id=v_owner_shift;
  if v_count<>0 then raise exception 'Cashier must not read another shift cash movements'; end if;
  select count(*) into v_count from public.cashier_shift_movements where shift_id=v_cashier_shift;
  if v_count<>1 then raise exception 'Cashier must read their own shift cash movements'; end if;

  begin
    insert into public.products(store_id,branch_id,sku,name,price)
    values(v_store,v_branch,'NFR005-DIRECT','Direct write attempt',1);
    raise exception 'Cashier must not insert products directly';
  exception when insufficient_privilege then null;
  end;

  update public.products set price=1 where id=v_product;
  get diagnostics v_rows = row_count;
  if v_rows<>0 then raise exception 'Cashier must not update product prices directly'; end if;

  begin
    insert into public.product_categories(store_id,branch_id,name)
    values(v_store,v_branch,'Direct category write');
    raise exception 'Cashier must not insert categories directly';
  exception when insufficient_privilege then null;
  end;

  if has_table_privilege('authenticated','public.activity_logs','INSERT')
     or has_table_privilege('authenticated','public.activity_logs','UPDATE')
     or has_table_privilege('authenticated','public.activity_logs','DELETE') then
    raise exception 'Activity logs must be immutable to authenticated clients';
  end if;

  if has_table_privilege('authenticated','public.sale_receipt_shares','SELECT') then
    raise exception 'Receipt share records must not be directly readable by authenticated users';
  end if;
  if exists(
    select 1 from pg_policies
    where schemaname='public' and cmd='ALL'
      and tablename in (
        'activity_logs','cashier_shift_movements','customers','inventory_movements',
        'product_categories','products','promotion_events','rental_assets','rental_bookings',
        'rental_maintenance','rental_payments','rental_refunds','product_serials','sale_receipt_shares'
      )
      and policyname like '%branch_scope%'
  ) then
    raise exception 'Permissive branch-wide FOR ALL policy remains on a role-scoped table';
  end if;
end;
$test$;
reset role;
rollback;
