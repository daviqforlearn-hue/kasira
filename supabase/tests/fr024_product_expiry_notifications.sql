-- FR-024: daily expiry notifications, deduplication, RLS and read-only client grants.
begin;
do $test$
declare
 v_owner uuid:='39000000-0000-4000-8000-000000000098';
 v_store uuid; v_branch uuid; v_product uuid; v_created integer; v_count integer;
begin
 insert into auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data)
 values(v_owner,'authenticated','authenticated','fr024-expiry@example.invalid','',now(),'{}'::jsonb,'{"account_type":"pemilik","nama_toko":"FR024 Expiry"}'::jsonb);
 select id into v_store from public.stores where owner_id=v_owner;
 select id into v_branch from public.store_branches where store_id=v_store and is_primary;
 insert into public.products(store_id,branch_id,sku,name,price,stock,expiry_date)
 values(v_store,v_branch,'FR024-EXP','Produk Akan Kedaluwarsa',25000,5,current_date+5) returning id into v_product;
 v_created:=private.generate_product_expiry_notifications();
 if v_created<>1 then raise exception 'Expected one owner notification for 7-day expiry bucket; got %',v_created; end if;
 v_created:=private.generate_product_expiry_notifications();
 if v_created<>0 then raise exception 'Duplicate expiry notifications were created'; end if;
 update public.products set expiry_date=current_date-1 where id=v_product;
 v_created:=private.generate_product_expiry_notifications();
 if v_created<>1 then raise exception 'Expected one separate expired-product notification; got %',v_created; end if;
 select count(*) into v_count from public.notifications where recipient_id=v_owner and entity_id=v_product;
 if v_count<>2 then raise exception 'Expected exactly two deduplicated expiry notifications; got %',v_count; end if;
 if not has_table_privilege('authenticated','public.notifications','select')
   or has_table_privilege('authenticated','public.notifications','insert')
   or has_table_privilege('authenticated','public.notifications','delete')
   or not has_column_privilege('authenticated','public.notifications','read_at','update')
   or has_column_privilege('authenticated','public.notifications','title','update')
   or has_table_privilege('anon','public.notifications','select') then
  raise exception 'Notification table grants are not scoped to read and mark-as-read';
 end if;
 if not (select relrowsecurity from pg_class where oid='public.notifications'::regclass) then
  raise exception 'Notifications must enforce RLS';
 end if;
 if (select count(*) from cron.job where jobname='kasira-product-expiry-notifications')<>1 then
  raise exception 'Daily product expiry notification cron job is missing or duplicated';
 end if;
end;
$test$;
rollback;
