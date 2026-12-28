-- FR-024: atomic serial reservation, sale assignment, return validation, warranty and audit history.
begin;
do $test$
declare
 v_owner uuid:='39000000-0000-4000-8000-000000000099';
 v_store uuid; v_branch uuid; v_product uuid; v_sale uuid; v_sale_item uuid;
 v_pending uuid; v_return uuid; v_sale2 uuid; v_sale_item2 uuid;
 v_serial1 uuid; v_serial2 uuid; v_bad_rejected boolean:=false; v_legacy_blocked boolean:=false; v_destination_branch uuid; v_destination_product uuid;
begin
 insert into auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data)
 values(v_owner,'authenticated','authenticated','fr024-lifecycle@example.invalid','',now(),'{}'::jsonb,'{"account_type":"pemilik","nama_toko":"FR024 Lifecycle"}'::jsonb);
 select id into v_store from public.stores where owner_id=v_owner;
 select id into v_branch from public.store_branches where store_id=v_store and is_primary;
 perform set_config('request.jwt.claim.sub',v_owner::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',v_owner::text,'role','authenticated')::text,true);
 perform set_config('app.branch_id',v_branch::text,true);
 insert into public.products(store_id,branch_id,sku,name,price,stock,variant_label,warranty_months,track_serials)
 values(v_store,v_branch,'FR024-LIFE','Unit Serial Lifecycle',100000,2,'128 GB / Hitam',12,true) returning id into v_product;
 insert into public.product_serials(store_id,branch_id,product_id,serial_number)
 values(v_store,v_branch,v_product,'LIFE-001') returning id into v_serial1;
 insert into public.product_serials(store_id,branch_id,product_id,serial_number)
 values(v_store,v_branch,v_product,'LIFE-002') returning id into v_serial2;
 perform public.open_cashier_shift(v_store,0);
 v_sale:=public.create_sale(jsonb_build_array(jsonb_build_object('product_id',v_product,'qty',1)),100000,'tunai',v_store,'39000000-0000-4000-8000-000000000101',null);
 select id into v_sale_item from public.sale_items where sale_id=v_sale and product_id=v_product;
 select id into v_serial1 from public.product_serials where sale_item_id=v_sale_item and status='sold';
 if v_serial1 is null or not exists(select 1 from public.product_serials where id=v_serial1 and warranty_starts_at=current_date and warranty_ends_at=(current_date+interval '12 months')::date) then
  raise exception 'Immediate sale did not assign serial and warranty dates';
 end if;
 v_pending:=public.create_pending_sale(jsonb_build_array(jsonb_build_object('product_id',v_product,'qty',1)),v_store,'39000000-0000-4000-8000-000000000102',null);
 select id into v_serial2 from public.product_serials where id<>v_serial1 and product_id=v_product;
 if not exists(select 1 from public.product_serials where id=v_serial2 and status='reserved' and sale_item_id in(select id from public.sale_items where sale_id=v_pending)) then
  raise exception 'Pending sale did not reserve serial';
 end if;
 update public.sales set expires_at=now()-interval '1 minute' where id=v_pending;
 perform public.expire_pending_sales();
 if not exists(select 1 from public.product_serials where id=v_serial2 and status='in_stock' and sale_item_id is null) then
  raise exception 'Expired pending sale did not release serial';
 end if;
 begin
  perform public.request_sale_return(v_sale,
   jsonb_build_array(jsonb_build_object('sale_item_id',v_sale_item,'quantity',1,'condition','layak_jual')),
   'Uji bypass RPC retur serial');
 exception when others then v_legacy_blocked:=true;
 end;
 if not v_legacy_blocked then raise exception 'Legacy return RPC bypassed serial selection guard'; end if;
 v_return:=public.request_sale_return_with_serials(v_sale,
  jsonb_build_array(jsonb_build_object('sale_item_id',v_sale_item,'quantity',1,'condition','layak_jual','serial_ids',jsonb_build_array(v_serial1))),
  'Uji retur unit serial layak jual');
 perform public.resolve_sale_return(v_return,true,true);
 if not exists(select 1 from public.product_serials where id=v_serial1 and status='returned' and sale_item_id is null) then
  raise exception 'Approved good-condition return did not release serial to returned stock';
 end if;
 v_sale2:=public.create_sale(jsonb_build_array(jsonb_build_object('product_id',v_product,'qty',1)),100000,'tunai',v_store,'39000000-0000-4000-8000-000000000103',null);
 select id into v_sale_item2 from public.sale_items where sale_id=v_sale2 and product_id=v_product;
 begin
  perform public.request_sale_return_with_serials(v_sale2,
   jsonb_build_array(jsonb_build_object('sale_item_id',v_sale_item2,'quantity',1,'condition','rusak','serial_ids',jsonb_build_array(v_serial2))),
   'Uji serial mismatch');
 exception when others then v_bad_rejected:=true;
 end;
 if not v_bad_rejected then raise exception 'Return accepted a serial belonging to another sale item'; end if;
 v_return:=public.request_sale_return_with_serials(v_sale2,
  jsonb_build_array(jsonb_build_object('sale_item_id',v_sale_item2,'quantity',1,'condition','rusak','serial_ids',jsonb_build_array(v_serial1))),
  'Uji retur unit serial rusak');
 perform public.resolve_sale_return(v_return,true,true);
 if not exists(select 1 from public.product_serials where id=v_serial1 and status='warranty' and sale_item_id is null) then
  raise exception 'Damaged return did not move serial to warranty status';
 end if;
 perform public.resolve_product_serial_warranty(v_serial1,'returned');
 if not exists(select 1 from public.product_serials where id=v_serial1 and status='returned' and sale_item_id is null) then
  raise exception 'Warranty resolution did not return repaired serial to stock';
 end if;
 if (select stock from public.products where id=v_product)<>2 then
  raise exception 'Warranty repair did not increase product stock atomically';
 end if;
 if has_table_privilege('authenticated','public.product_serials','update') then
  raise exception 'Authenticated users can bypass the serial lifecycle RPC';
 end if;
 if not has_table_privilege('authenticated','public.sale_return_serials','select')
   or has_table_privilege('authenticated','public.sale_return_serials','insert')
   or has_table_privilege('authenticated','public.sale_return_serials','update')
   or has_table_privilege('authenticated','public.sale_return_serials','delete')
   or has_table_privilege('anon','public.sale_return_serials','select') then
  raise exception 'Sale return serial grants are not read-only and role-scoped';
 end if;
 if not has_table_privilege('authenticated','public.product_serial_events','select')
   or has_table_privilege('authenticated','public.product_serial_events','insert') then
  raise exception 'Serial event history grants are not read-only';
 end if;
 if not (select relrowsecurity from pg_class where oid='public.sale_return_serials'::regclass)
   or not (select relrowsecurity from pg_class where oid='public.product_serial_events'::regclass) then
  raise exception 'Serial audit/return relations must enforce RLS';
 end if;
 if not has_function_privilege('authenticated','public.resolve_product_serial_warranty(uuid,text)','execute') then
  raise exception 'Warranty resolution RPC is not granted to authenticated';
 end if;
 if (select count(*) from public.product_serial_events where product_serial_id in(v_serial1,v_serial2))<8 then
  raise exception 'Serial event history is incomplete';
 end if;
 update public.stores set plan='multi' where id=v_store;
 v_destination_branch:=public.create_store_branch('BR-02','Cabang Serial 2','Alamat uji');
 insert into public.products(store_id,branch_id,sku,name,price,stock,track_serials)
 values(v_store,v_destination_branch,'FR024-LIFE','Unit Serial Lifecycle',100000,0,true) returning id into v_destination_product;
 perform set_config('app.branch_id',v_branch::text,true);
 perform public.create_inventory_transfer(v_product,v_destination_product,1,'Uji transfer serial antar cabang');
 if not exists(select 1 from public.product_serials where id in(v_serial1,v_serial2) and branch_id=v_destination_branch and product_id=v_destination_product and status in('in_stock','returned')) then
  raise exception 'Inventory transfer did not move the matching serial to destination branch';
 end if;
end;
$test$;
rollback;
