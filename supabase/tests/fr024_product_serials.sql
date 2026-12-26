begin;
do $test$
declare
 v_owner uuid := '39000000-0000-4000-8000-000000000001';
 v_store uuid; v_branch uuid; v_product uuid; v_serial uuid; v_rejected boolean := false;
begin
 insert into auth.users (id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data)
 values(v_owner,'authenticated','authenticated','fr024-unit-test@example.invalid','',now(),'{}'::jsonb,'{"account_type":"pemilik","nama_toko":"FR024 Unit Test"}'::jsonb);
 select id into v_store from public.stores where owner_id=v_owner;
 select id into v_branch from public.store_branches where store_id=v_store and is_primary;
 perform set_config('request.jwt.claim.sub',v_owner::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',v_owner::text,'role','authenticated')::text,true);
 insert into public.products(store_id,branch_id,sku,name,price,stock,variant_label,warranty_months,expiry_date)
 values(v_store,v_branch,'UNIT-001','Perangkat Uji',100000,2,'128 GB / Hitam',12,current_date + 20) returning id into v_product;
 insert into public.product_serials(store_id,branch_id,product_id,serial_number,warranty_starts_at,warranty_ends_at)
 values(v_store,v_branch,v_product,' SN-001 ',current_date,current_date + 365) returning id into v_serial;
 if not exists(select 1 from public.product_serials where id=v_serial and serial_number='SN-001' and status='in_stock') then raise exception 'Serial normalization or initial state failed'; end if;
 begin
  insert into public.product_serials(store_id,branch_id,product_id,serial_number) values(v_store,v_branch,v_product,'sn-001');
 exception when unique_violation then v_rejected:=true;
 end;
 if not v_rejected then raise exception 'Case-insensitive duplicate serial was accepted'; end if;
 v_rejected:=false;
 begin
  insert into public.product_serials(store_id,branch_id,product_id,serial_number) values(v_store,v_branch,gen_random_uuid(),'SN-WRONG-STORE');
 exception when foreign_key_violation then v_rejected:=true;
 end;
 if not v_rejected then raise exception 'Cross-store serial/product association was accepted'; end if;
 if not (select relrowsecurity from pg_class where oid='public.product_serials'::regclass) then raise exception 'Serial table RLS is not enabled'; end if;
 if has_table_privilege('anon','public.product_serials','select') then raise exception 'Anonymous serial access unexpectedly granted'; end if;
end;
$test$;
rollback;
