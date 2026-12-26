begin;
do $fr020$
declare
 v_user uuid:=gen_random_uuid(); v_store uuid; v_branch uuid; v_product uuid;
 v_shift1 uuid; v_shift2 uuid; v_offline uuid:=gen_random_uuid(); v_result jsonb; v_sale uuid;
 v_conflict uuid:=gen_random_uuid(); v_message text;
begin
 insert into auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
 values(v_user,'authenticated','authenticated','fr020-shift-'||replace(v_user::text,'-','')||'@kasira.test','',now(),'{}',
 jsonb_build_object('account_type','pemilik','nama_toko','Offline Shift Test','payment_methods',jsonb_build_array('tunai')),now(),now());
 select id into v_store from public.stores where owner_id=v_user;
 select id into v_branch from public.store_branches where store_id=v_store and is_primary;
 perform set_config('request.jwt.claim.sub',v_user::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',v_user::text,'role','authenticated')::text,true);
 insert into public.products(store_id,branch_id,sku,name,price,cost,stock) values(v_store,v_branch,'OFFLINE-SHIFT','Offline Shift Product',75,30,0) returning id into v_product;
 insert into public.cashier_shifts(store_id,branch_id,cashier_id,cashier_email,opening_cash,status) values(v_store,v_branch,v_user,'fr020@kasira.test',0,'open') returning id into v_shift1;
 v_result:=public.sync_offline_cash_sale(v_offline,v_branch,v_shift1,jsonb_build_array(jsonb_build_object('product_id',v_product,'qty',1)),75,null,
 jsonb_build_object('items',jsonb_build_array(jsonb_build_object('product_id',v_product,'qty',1,'sku','OFFLINE-SHIFT','name','Offline Shift Product','price',75,'cost',30)),
 'subtotal',75,'discount_amount',0,'tax_rate',0,'tax_amount',0,'rounding_adjustment',0,'total',75,'discount_percent',0,'tax_enabled',false,'rounding_increment',1,'rounding_mode','nearest'),now());
 if v_result->>'status'<>'conflict' then raise exception 'Expected initial stock conflict'; end if;
 update public.cashier_shifts set status='closed',closed_at=now(),closing_cash=0,expected_cash=0 where id=v_shift1;
 insert into public.cashier_shifts(store_id,branch_id,cashier_id,cashier_email,opening_cash,status) values(v_store,v_branch,v_user,'fr020@kasira.test',0,'open') returning id into v_shift2;
 perform public.reassign_offline_sale_shift((v_result->>'id')::uuid,v_shift2);
 perform public.resolve_offline_sale_conflict((v_result->>'id')::uuid,'retry','Shift baru dibuka untuk kasir yang sama');
 update public.products set stock=1 where id=v_product;
 v_result:=public.sync_offline_cash_sale(v_offline,v_branch,v_shift2,jsonb_build_array(jsonb_build_object('product_id',v_product,'qty',1)),75,null,
 jsonb_build_object('items',jsonb_build_array(jsonb_build_object('product_id',v_product,'qty',1,'sku','OFFLINE-SHIFT','name','Offline Shift Product','price',75,'cost',30)),
 'subtotal',75,'discount_amount',0,'tax_rate',0,'tax_amount',0,'rounding_adjustment',0,'total',75,'discount_percent',0,'tax_enabled',false,'rounding_increment',1,'rounding_mode','nearest'),now());
 if v_result->>'status'<>'synced' then raise exception 'Reassigned offline sale did not sync: %',v_result; end if;
 v_sale:=(v_result->>'sale_id')::uuid;
 if not exists(select 1 from public.sales where id=v_sale and branch_id=v_branch) then raise exception 'Reassigned sale was not stored in its original branch'; end if;

 -- An unresolved offline queue item must prevent closing its shift.
 insert into public.products(store_id,branch_id,sku,name,price,cost,stock) values(v_store,v_branch,'OFFLINE-PENDING','Pending Conflict',10,5,0) returning id into v_product;
 v_conflict:=gen_random_uuid();
 v_result:=public.sync_offline_cash_sale(v_conflict,v_branch,v_shift2,jsonb_build_array(jsonb_build_object('product_id',v_product,'qty',1)),10,null,
 jsonb_build_object('items',jsonb_build_array(jsonb_build_object('product_id',v_product,'qty',1,'sku','OFFLINE-PENDING','name','Pending Conflict','price',10,'cost',5)),
 'subtotal',10,'discount_amount',0,'tax_rate',0,'tax_amount',0,'rounding_adjustment',0,'total',10,'discount_percent',0,'tax_enabled',false,'rounding_increment',1,'rounding_mode','nearest'),now());
 if v_result->>'status'<>'conflict' then raise exception 'Expected pending conflict for shift-close test'; end if;
 begin
  perform public.close_cashier_shift(v_shift2,0,'acceptance');
  raise exception 'Shift close was allowed with unresolved offline queue';
 exception when others then
  get stacked diagnostics v_message=message_text;
  if v_message='Shift close was allowed with unresolved offline queue' then raise; end if;
 end;
end $fr020$;
rollback;