-- End-to-end acceptance for multi-branch isolation, stock transfers and offline cash sync.
-- Every fixture is rolled back.
begin;
do $fr019$
declare
 v_user uuid:=gen_random_uuid(); v_staff uuid:=gen_random_uuid(); v_admin uuid:=gen_random_uuid(); v_global_admin uuid:=gen_random_uuid(); v_other uuid:=gen_random_uuid();
 v_store uuid; v_primary uuid; v_branch2 uuid; v_src uuid; v_dst uuid; v_transfer uuid;
 v_shift uuid; v_sale uuid; v_result jsonb; v_offline_id uuid:=gen_random_uuid(); v_conflict_id uuid:=gen_random_uuid(); v_global_conflict_id uuid:=gen_random_uuid();
 v_asset_primary uuid; v_asset_branch2 uuid; v_booking_primary uuid; v_booking_branch2 uuid;
 v_category_primary uuid; v_category_branch2 uuid;
 v_maintenance_primary uuid; v_maintenance_branch2 uuid; v_payment_primary uuid; v_payment_branch2 uuid;
begin
 insert into auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
 values(v_user,'authenticated','authenticated','fr019-owner-'||replace(v_user::text,'-','')||'@kasira.test','',now(),'{}',
 jsonb_build_object('account_type','pemilik','nama_toko','Kasira Acceptance','payment_methods',jsonb_build_array('tunai')),now(),now());
 select id into v_store from public.stores where owner_id=v_user;
 if v_store is null then raise exception 'Owner signup did not provision a store'; end if;
 select id into v_primary from public.store_branches where store_id=v_store and is_primary;
 if v_primary is null then raise exception 'New store primary branch was not provisioned'; end if;
 perform set_config('request.jwt.claim.sub',v_user::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',v_user::text,'role','authenticated')::text,true);
 update public.stores set plan='multi' where id=v_store;
 v_branch2:=public.create_store_branch('CABANG02','Cabang Kedua','Alamat uji');
 if not exists(select 1 from public.store_branches where id=v_branch2 and store_id=v_store and not is_primary) then raise exception 'Multi branch creation failed'; end if;

 insert into auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
 values(v_staff,'authenticated','authenticated','fr019-staff-'||replace(v_staff::text,'-','')||'@kasira.test','',now(),'{}','{"staff":"true"}',now(),now());
 insert into public.store_members(store_id,user_id,email,role,active) values(v_store,v_staff,'fr019-staff@kasira.test','kasir',true);
 insert into auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
 values(v_admin,'authenticated','authenticated','fr019-admin-'||replace(v_admin::text,'-','')||'@kasira.test','',now(),'{}','{"staff":"true"}',now(),now());
 insert into public.store_members(store_id,user_id,email,role,active)
 values(v_store,v_admin,'fr019-admin@kasira.test','kasir',true);
 insert into public.branch_members(branch_id,store_id,user_id,role,active)
 values(v_branch2,v_store,v_admin,'admin',true);
 update public.branch_members set active=false where branch_id=v_primary and user_id=v_admin;
 insert into auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
 values(v_global_admin,'authenticated','authenticated','fr019-global-admin-'||replace(v_global_admin::text,'-','')||'@kasira.test','',now(),'{}','{"staff":"true"}',now(),now());
 insert into public.store_members(store_id,user_id,email,role,active)
 values(v_store,v_global_admin,'fr019-global-admin@kasira.test','admin',true);
 insert into public.rental_assets(store_id,branch_id,asset_code,name,billing_unit,daily_rate,deposit_amount)
 values(v_store,v_primary,'FR019-P1','Rental Cabang Utama','daily',500,0) returning id into v_asset_primary;
 insert into public.rental_assets(store_id,branch_id,asset_code,name,billing_unit,daily_rate,deposit_amount)
 values(v_store,v_branch2,'FR019-B2','Rental Cabang Kedua','daily',500,0) returning id into v_asset_branch2;
 insert into public.rental_maintenance(store_id,branch_id,asset_id,title,cost,status)
 values(v_store,v_primary,v_asset_primary,'Servis Cabang Utama',10,'scheduled') returning id into v_maintenance_primary;
 insert into public.rental_maintenance(store_id,branch_id,asset_id,title,cost,status)
 values(v_store,v_branch2,v_asset_branch2,'Servis Cabang Kedua',10,'scheduled') returning id into v_maintenance_branch2;
 insert into public.rental_bookings(store_id,branch_id,asset_id,booking_code,customer_name,starts_at,ends_at,status,billing_unit)
 values(v_store,v_primary,v_asset_primary,'','Pelanggan Utama',now()+interval '30 days',now()+interval '31 days','confirmed','daily')
 returning id into v_booking_primary;
 insert into public.rental_bookings(store_id,branch_id,asset_id,booking_code,customer_name,starts_at,ends_at,status,billing_unit)
 values(v_store,v_branch2,v_asset_branch2,'','Pelanggan Kedua',now()+interval '30 days',now()+interval '31 days','confirmed','daily')
 returning id into v_booking_branch2;
 insert into public.rental_payments(store_id,branch_id,booking_id,amount,method,status)
 values(v_store,v_primary,v_booking_primary,100,'transfer','confirmed') returning id into v_payment_primary;
 insert into public.rental_payments(store_id,branch_id,booking_id,amount,method,status)
 values(v_store,v_branch2,v_booking_branch2,100,'transfer','confirmed') returning id into v_payment_branch2;
 insert into public.rental_refunds(store_id,branch_id,payment_id,amount,method,reason)
 values(v_store,v_primary,v_payment_primary,50,'transfer','Uji isolasi') ;
 insert into public.rental_refunds(store_id,branch_id,payment_id,amount,method,reason)
 values(v_store,v_branch2,v_payment_branch2,50,'transfer','Uji isolasi') ;
 insert into public.promotion_events(store_id,branch_id,name,code,discount_percent,starts_at,ends_at)
 values(v_store,v_primary,'Promo Cabang Utama','FR019-P1',5,now(),now()+interval '1 day');
 insert into public.promotion_events(store_id,branch_id,name,code,discount_percent,starts_at,ends_at)
 values(v_store,v_branch2,'Promo Cabang Kedua','FR019-B2',5,now(),now()+interval '1 day');
 update public.branch_members set active=false where branch_id=v_primary and user_id=v_staff;
 insert into public.branch_members(branch_id,store_id,user_id,role,active) values(v_branch2,v_store,v_staff,'kasir',true);
 perform set_config('request.jwt.claim.sub',v_staff::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',v_staff::text,'role','authenticated')::text,true);
 if private.user_can_access_branch(v_primary,false) then raise exception 'Staff can access an unassigned branch'; end if;
 if not private.user_can_access_branch(v_branch2,false) then raise exception 'Staff cannot access assigned branch'; end if;
 if private.user_can_access_branch(v_branch2,true) then raise exception 'Cashier was escalated to branch manager'; end if;
 perform public.set_active_branch(v_branch2);
 if private.current_branch_id(v_store)<>v_branch2 then raise exception 'Active branch preference did not switch'; end if;
 insert into auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
 values(v_other,'authenticated','authenticated','fr019-outsider-'||replace(v_other::text,'-','')||'@kasira.test','',now(),'{}','{"staff":"true"}',now(),now());
 begin
  insert into public.branch_members(branch_id,store_id,user_id,role,active) values(v_branch2,v_store,v_other,'kasir',true);
  raise exception 'Non-member account was granted branch access';
 exception when sqlstate '23514' then null;
 end;

 perform set_config('request.jwt.claim.sub',v_user::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',v_user::text,'role','authenticated')::text,true);
 perform set_config('app.branch_id',v_primary::text,true);
 insert into public.products(store_id,branch_id,sku,name,price,cost,stock) values(v_store,v_primary,'TRANSFER-01','Barang Transfer',100,50,5) returning id into v_src;
 insert into public.products(store_id,branch_id,sku,name,price,cost,stock) values(v_store,v_branch2,'TRANSFER-01','Barang Transfer',100,50,0) returning id into v_dst;
 insert into public.product_categories(store_id,branch_id,name)
 values(v_store,v_primary,'Kategori Utama FR019') returning id into v_category_primary;
 insert into public.product_categories(store_id,branch_id,name)
 values(v_store,v_branch2,'Kategori Cabang2 FR019') returning id into v_category_branch2;
 v_transfer:=public.create_inventory_transfer(v_src,v_dst,2,'Acceptance transfer');
 perform set_config('test.transfer_source_product',v_src::text,true);
 perform set_config('test.transfer_destination_product',v_dst::text,true);
 if (select stock from public.products where id=v_src)<>3 or (select stock from public.products where id=v_dst)<>2 then raise exception 'Transfer stock balances incorrect'; end if;
 if (select count(*) from public.inventory_movements where reference_id=v_transfer and movement_type in('transfer_out','transfer_in'))<>2 then raise exception 'Transfer ledger must contain paired movements'; end if;

 perform public.set_active_branch(v_primary);
 insert into public.products(store_id,branch_id,sku,name,price,cost,stock) values(v_store,v_primary,'OFFLINE-01','Barang Offline',100,40,2) returning id into v_src;
 insert into public.cashier_shifts(store_id,branch_id,cashier_id,cashier_email,opening_cash,status)
 values(v_store,v_primary,v_user,'acceptance@kasira.test',0,'open') returning id into v_shift;
 v_result:=public.sync_offline_cash_sale(v_offline_id,v_primary,v_shift,
  jsonb_build_array(jsonb_build_object('product_id',v_src,'qty',1)),100,null,
  jsonb_build_object('items',jsonb_build_array(jsonb_build_object('product_id',v_src,'qty',1,'sku','OFFLINE-01','name','Barang Offline','price',100,'cost',40)),
   'subtotal',100,'discount_amount',0,'tax_rate',0,'tax_amount',0,'rounding_adjustment',0,'total',100,'discount_percent',0,'tax_enabled',false,'rounding_increment',1,'rounding_mode','nearest'),now());
 if v_result->>'status'<>'synced' then raise exception 'Offline cash sale failed: %',v_result; end if;
 v_sale:=(v_result->>'sale_id')::uuid;
 if not exists(select 1 from public.sales where id=v_sale and branch_id=v_primary and method='tunai') then raise exception 'Synced sale missing or wrong branch'; end if;
 v_result:=public.sync_offline_cash_sale(v_offline_id,v_primary,v_shift,
  jsonb_build_array(jsonb_build_object('product_id',v_src,'qty',1)),100,null,
  jsonb_build_object('items',jsonb_build_array(jsonb_build_object('product_id',v_src,'qty',1,'sku','OFFLINE-01','name','Barang Offline','price',100,'cost',40)),
   'subtotal',100,'discount_amount',0,'tax_rate',0,'tax_amount',0,'rounding_adjustment',0,'total',100,'discount_percent',0,'tax_enabled',false,'rounding_increment',1,'rounding_mode','nearest'),now());
 if v_result->>'sale_id'<>v_sale::text then raise exception 'Idempotent retry created duplicate sale'; end if;

 insert into public.products(store_id,branch_id,sku,name,price,cost,stock) values(v_store,v_primary,'OFFLINE-02','Barang Konflik',50,20,0) returning id into v_dst;
 v_result:=public.sync_offline_cash_sale(v_conflict_id,v_primary,v_shift,
  jsonb_build_array(jsonb_build_object('product_id',v_dst,'qty',1)),50,null,
  jsonb_build_object('items',jsonb_build_array(jsonb_build_object('product_id',v_dst,'qty',1,'sku','OFFLINE-02','name','Barang Konflik','price',50,'cost',20)),
   'subtotal',50,'discount_amount',0,'tax_rate',0,'tax_amount',0,'rounding_adjustment',0,'total',50,'discount_percent',0,'tax_enabled',false,'rounding_increment',1,'rounding_mode','nearest'),now());
 if v_result->>'status'<>'conflict' then raise exception 'Insufficient stock must persist a conflict'; end if;
 update public.products set stock=1 where id=v_dst;
 perform public.resolve_offline_sale_conflict((v_result->>'id')::uuid,'retry','Stok sudah direkonsiliasi');
 v_result:=public.sync_offline_cash_sale(v_conflict_id,v_primary,v_shift,
  jsonb_build_array(jsonb_build_object('product_id',v_dst,'qty',1)),50,null,
  jsonb_build_object('items',jsonb_build_array(jsonb_build_object('product_id',v_dst,'qty',1,'sku','OFFLINE-02','name','Barang Konflik','price',50,'cost',20)),
   'subtotal',50,'discount_amount',0,'tax_rate',0,'tax_amount',0,'rounding_adjustment',0,'total',50,'discount_percent',0,'tax_enabled',false,'rounding_increment',1,'rounding_mode','nearest'),now());
 if v_result->>'status'<>'synced' then raise exception 'Admin retry after stock correction failed: %',v_result; end if;

 insert into public.products(store_id,branch_id,sku,name,price,cost,stock)
 values(v_store,v_primary,'OFFLINE-03','Konflik untuk admin global',50,20,0) returning id into v_dst;
 v_result:=public.sync_offline_cash_sale(v_global_conflict_id,v_primary,v_shift,
  jsonb_build_array(jsonb_build_object('product_id',v_dst,'qty',1)),50,null,
  jsonb_build_object('items',jsonb_build_array(jsonb_build_object('product_id',v_dst,'qty',1,'sku','OFFLINE-03','name','Konflik untuk admin global','price',50,'cost',20)),
   'subtotal',50,'discount_amount',0,'tax_rate',0,'tax_amount',0,'rounding_adjustment',0,'total',50,'discount_percent',0,'tax_enabled',false,'rounding_increment',1,'rounding_mode','nearest'),now());
 if v_result->>'status'<>'conflict' then raise exception 'Global admin conflict fixture was not created'; end if;
 perform set_config('test.offline_conflict_id',(v_result->>'id'),true);

 perform set_config('request.jwt.claim.sub',v_staff::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',v_staff::text,'role','authenticated')::text,true);
 perform set_config('test.primary_branch',v_primary::text,true);
 perform set_config('test.assigned_branch',v_branch2::text,true);
 perform set_config('test.store_id',v_store::text,true);
 perform set_config('test.staff_id',v_staff::text,true);
 perform set_config('test.admin_id',v_admin::text,true);
 perform set_config('test.global_admin_id',v_global_admin::text,true);
end $fr019$;

set local role authenticated;
do $fr019$
begin
 if exists(select 1 from public.products where branch_id=current_setting('test.primary_branch')::uuid) then raise exception 'RLS exposed unassigned branch inventory'; end if;
 if not exists(select 1 from public.products where branch_id=current_setting('test.assigned_branch')::uuid) then raise exception 'RLS hid assigned branch inventory'; end if;
 if exists(select 1 from public.rental_assets where store_id=current_setting('test.store_id')::uuid)
   or exists(select 1 from public.rental_bookings where store_id=current_setting('test.store_id')::uuid)
   or exists(select 1 from public.rental_maintenance where store_id=current_setting('test.store_id')::uuid)
   or exists(select 1 from public.rental_payments where store_id=current_setting('test.store_id')::uuid)
   or exists(select 1 from public.rental_refunds where store_id=current_setting('test.store_id')::uuid) then
   raise exception 'Cashier must not read manager-only rental and finance records';
 end if;
 if exists(select 1 from public.inventory_transfers where store_id=current_setting('test.store_id')::uuid) then
   raise exception 'Cashier must not read stock transfer records';
 end if;
 if exists(select 1 from public.promotion_events where branch_id=current_setting('test.primary_branch')::uuid)
   or not exists(select 1 from public.promotion_events where branch_id=current_setting('test.assigned_branch')::uuid) then raise exception 'RLS did not isolate promotion events by branch'; end if;
end $fr019$;

reset role;
do $fr019_admin_context$
begin
 perform set_config('request.jwt.claim.sub',current_setting('test.admin_id'),true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('test.admin_id'),'role','authenticated')::text,true);
end $fr019_admin_context$;
set local role authenticated;
do $fr019_admin$
declare
 v_rows integer;
begin
 if private.user_can_access_branch(current_setting('test.primary_branch')::uuid,true) then
   raise exception 'Branch admin can access an unassigned branch';
 end if;
 if not private.user_can_access_branch(current_setting('test.assigned_branch')::uuid,true) then
   raise exception 'Branch admin cannot access assigned branch';
 end if;
 if not exists(select 1 from public.store_branches where id=current_setting('test.assigned_branch')::uuid)
   or exists(select 1 from public.store_branches where id=current_setting('test.primary_branch')::uuid) then
   raise exception 'Branch admin branch selector is not limited to assigned branches';
 end if;
 if exists(select 1 from public.store_members where user_id=current_setting('test.global_admin_id')::uuid) then
   raise exception 'Branch admin can read unassigned store staff';
 end if;
 perform public.set_active_branch(current_setting('test.assigned_branch')::uuid);
 begin
   perform public.resolve_offline_sale_conflict(current_setting('test.offline_conflict_id')::uuid,'reject','Denied branch-admin cross-branch resolution');
   raise exception 'Branch admin resolved an offline conflict in an unassigned branch';
 exception when insufficient_privilege then null;
 end;
  if exists(select 1 from public.offline_sales where branch_id=current_setting('test.primary_branch')::uuid)
   or exists(select 1 from public.inventory_transfers where source_branch_id=current_setting('test.primary_branch')::uuid or destination_branch_id=current_setting('test.primary_branch')::uuid) then
   raise exception 'Branch admin can read cross-branch offline sales or transfers';
 end if;
 begin
   perform public.create_inventory_transfer(current_setting('test.transfer_destination_product')::uuid,current_setting('test.transfer_source_product')::uuid,1,'Denied cross-branch transfer');
   raise exception 'Branch admin created a cross-branch transfer';
 exception when insufficient_privilege then null;
 end;
 begin
   perform public.set_active_branch(current_setting('test.primary_branch')::uuid);
   raise exception 'Branch admin switched to an unassigned branch';
 exception when insufficient_privilege then null;
 end;
 if exists(select 1 from public.products where branch_id=current_setting('test.primary_branch')::uuid)
   or not exists(select 1 from public.products where branch_id=current_setting('test.assigned_branch')::uuid) then
   raise exception 'Branch admin product visibility is not scoped';
 end if;
 if exists(select 1 from public.product_categories where branch_id=current_setting('test.primary_branch')::uuid)
   or not exists(select 1 from public.product_categories where branch_id=current_setting('test.assigned_branch')::uuid) then
   raise exception 'Branch admin category visibility is not scoped';
 end if;
 if exists(select 1 from public.rental_assets where branch_id=current_setting('test.primary_branch')::uuid)
   or not exists(select 1 from public.rental_assets where branch_id=current_setting('test.assigned_branch')::uuid) then
   raise exception 'Branch admin rental visibility is not scoped';
 end if;
 if exists(select 1 from public.rental_bookings where branch_id=current_setting('test.primary_branch')::uuid)
   or not exists(select 1 from public.rental_bookings where branch_id=current_setting('test.assigned_branch')::uuid) then
   raise exception 'Branch admin booking visibility is not scoped';
 end if;
 if exists(select 1 from public.rental_payments where branch_id=current_setting('test.primary_branch')::uuid)
   or not exists(select 1 from public.rental_payments where branch_id=current_setting('test.assigned_branch')::uuid) then
   raise exception 'Branch admin payment visibility is not scoped';
 end if;
 if exists(select 1 from public.promotion_events where branch_id=current_setting('test.primary_branch')::uuid)
   or not exists(select 1 from public.promotion_events where branch_id=current_setting('test.assigned_branch')::uuid) then
   raise exception 'Branch admin promotion visibility is not scoped';
 end if;

 update public.products set price=999 where branch_id=current_setting('test.primary_branch')::uuid;
 get diagnostics v_rows=row_count;
 if v_rows<>0 then raise exception 'Branch admin changed product in unassigned branch'; end if;
 begin
   insert into public.products(store_id,branch_id,sku,name,price)
   values(current_setting('test.store_id')::uuid,current_setting('test.primary_branch')::uuid,'FR019-DENIED','Denied product',1);
   raise exception 'Branch admin inserted product in unassigned branch';
 exception when insufficient_privilege then null;
 end;
 insert into public.products(store_id,branch_id,sku,name,price)
 values(current_setting('test.store_id')::uuid,current_setting('test.assigned_branch')::uuid,'FR019-ADMIN-OK','Assigned product',1);

 begin
   insert into public.product_categories(store_id,branch_id,name)
   values(current_setting('test.store_id')::uuid,current_setting('test.primary_branch')::uuid,'Denied category');
   raise exception 'Branch admin inserted category in unassigned branch';
 exception when insufficient_privilege then null;
 end;
 insert into public.product_categories(store_id,branch_id,name)
 values(current_setting('test.store_id')::uuid,current_setting('test.assigned_branch')::uuid,'Assigned category');

 begin
   insert into public.rental_assets(store_id,branch_id,asset_code,name)
   values(current_setting('test.store_id')::uuid,current_setting('test.primary_branch')::uuid,'FR019-DENIED','Denied rental');
   raise exception 'Branch admin inserted rental in unassigned branch';
 exception when insufficient_privilege then null;
 end;
 insert into public.rental_assets(store_id,branch_id,asset_code,name)
 values(current_setting('test.store_id')::uuid,current_setting('test.assigned_branch')::uuid,'FR019-ADMIN-OK','Assigned rental');

 begin
   insert into public.promotion_events(store_id,branch_id,name,code,discount_percent,starts_at,ends_at)
   values(current_setting('test.store_id')::uuid,current_setting('test.primary_branch')::uuid,'Denied promo','FR019-DENIED',5,now(),now()+interval '1 day');
   raise exception 'Branch admin inserted promotion in unassigned branch';
 exception when insufficient_privilege then null;
 end;
 begin
   perform public.create_store_branch('FR019-DENIED','Cabang Ditolak','');
   raise exception 'Branch admin created a store-wide branch';
 exception when insufficient_privilege then null;
 end;
 insert into public.promotion_events(store_id,branch_id,name,code,discount_percent,starts_at,ends_at)
 values(current_setting('test.store_id')::uuid,current_setting('test.assigned_branch')::uuid,'Assigned promo','FR019-ADMIN-OK',5,now(),now()+interval '1 day');
end $fr019_admin$;
reset role;


reset role;
do $fr019_global_admin_context$
begin
 perform set_config('request.jwt.claim.sub',current_setting('test.global_admin_id'),true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('test.global_admin_id'),'role','authenticated')::text,true);
end $fr019_global_admin_context$;
set local role authenticated;
do $fr019_global_admin$
declare v_rows integer; v_new_branch uuid;
begin
 if not exists(select 1 from public.products where branch_id=current_setting('test.primary_branch')::uuid)
   or not exists(select 1 from public.products where branch_id=current_setting('test.assigned_branch')::uuid) then
   raise exception 'Global store admin must see products in all branches';
 end if;
 if (select count(*) from public.store_branches where store_id=current_setting('test.store_id')::uuid and active)<2 then
   raise exception 'Global store admin must see all active branches';
 end if;
 if (select count(*) from public.store_members where store_id=current_setting('test.store_id')::uuid)<3 then
   raise exception 'Global store admin must see the store staff roster';
 end if;
 perform public.set_active_branch(current_setting('test.primary_branch')::uuid);
 perform public.set_active_branch(current_setting('test.assigned_branch')::uuid);
 perform public.resolve_offline_sale_conflict(current_setting('test.offline_conflict_id')::uuid,'reject','Global admin resolution');
 if not exists(select 1 from public.offline_sales where id=current_setting('test.offline_conflict_id')::uuid and status='rejected') then
   raise exception 'Global admin could not resolve an offline conflict in another branch';
 end if;
 if not exists(select 1 from public.offline_sales where branch_id=current_setting('test.primary_branch')::uuid)
   or not exists(select 1 from public.inventory_transfers where source_branch_id=current_setting('test.primary_branch')::uuid or destination_branch_id=current_setting('test.primary_branch')::uuid) then
   raise exception 'Global store admin must see cross-branch offline sales and transfers';
 end if;
 perform public.create_inventory_transfer(current_setting('test.transfer_destination_product')::uuid,current_setting('test.transfer_source_product')::uuid,1,'Global admin cross-branch transfer');
 if not exists(select 1 from public.rental_assets where branch_id=current_setting('test.primary_branch')::uuid)
   or not exists(select 1 from public.rental_assets where branch_id=current_setting('test.assigned_branch')::uuid) then
   raise exception 'Global store admin must see rental assets in all branches';
 end if;
 if not exists(select 1 from public.promotion_events where branch_id=current_setting('test.primary_branch')::uuid)
   or not exists(select 1 from public.promotion_events where branch_id=current_setting('test.assigned_branch')::uuid) then
   raise exception 'Global store admin must see promotions in all branches';
 end if;
 update public.products set price=101 where branch_id=current_setting('test.primary_branch')::uuid and sku='TRANSFER-01';
 get diagnostics v_rows=row_count;
 if v_rows<>1 then raise exception 'Global store admin must manage product in any branch'; end if;
 v_new_branch:=public.create_store_branch('FR019-GLOBAL','Cabang Global Admin','');
 if not exists(select 1 from public.store_branches where id=v_new_branch and store_id=current_setting('test.store_id')::uuid) then
   raise exception 'Global store admin could not create a branch';
 end if;
end $fr019_global_admin$;
reset role;

do $fr019$
begin
 delete from public.store_members where store_id=current_setting('test.store_id')::uuid and user_id=current_setting('test.staff_id')::uuid;
 perform set_config('request.jwt.claim.sub',current_setting('test.staff_id'),true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('test.staff_id'),'role','authenticated')::text,true);
 if private.user_can_access_branch(current_setting('test.assigned_branch')::uuid,false) then raise exception 'Deleted store member retained branch access'; end if;
end $fr019$;
rollback;