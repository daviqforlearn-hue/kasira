-- SRS S06 exception: cashier may look up one receipt by code for a return, but not browse another cashier's history.
-- A return remains pending manager approval. Fixtures are rolled back.
begin;
do $test$
declare
  v_owner uuid:=gen_random_uuid();
  v_cashier uuid:=gen_random_uuid();
  v_store uuid;
  v_branch uuid;
  v_shift uuid;
  v_sale uuid;
  v_item uuid;
  v_return uuid;
  v_prefix text;
  v_found uuid;
  v_requested_by uuid;
  v_status text;
begin
  insert into auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
  values(v_owner,'authenticated','authenticated','s06-owner-'||replace(v_owner::text,'-','')||'@kasira.test','',now(),'{}',
    jsonb_build_object('account_type','pemilik','nama_toko','S06 Receipt Lookup','alamat_toko','Alamat uji','payment_methods',jsonb_build_array('tunai')),now(),now());
  select id into v_store from public.stores where owner_id=v_owner;
  select id into v_branch from public.store_branches where store_id=v_store and is_primary;
  if v_store is null or v_branch is null then raise exception 'Owner fixture failed'; end if;

  insert into auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
  values(v_cashier,'authenticated','authenticated','s06-cashier-'||replace(v_cashier::text,'-','')||'@kasira.test','',now(),'{}','{"staff":true}',now(),now());
  insert into public.store_members(store_id,user_id,email,role,active)
  values(v_store,v_cashier,'s06-cashier@kasira.test','kasir',true);
  insert into public.branch_members(branch_id,store_id,user_id,role,active)
  values(v_branch,v_store,v_cashier,'kasir',true)
  on conflict(branch_id,user_id) do update set active=true,role='kasir';

  perform set_config('request.jwt.claim.sub',v_owner::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',v_owner::text,'role','authenticated')::text,true);
  insert into public.cashier_shifts(store_id,branch_id,cashier_id,cashier_email,opening_cash,status)
  values(v_store,v_branch,v_owner,'s06-owner@kasira.test',0,'open') returning id into v_shift;
  insert into public.sales(store_id,branch_id,cashier_id,shift_id,total,paid,change_amount,method,status,subtotal)
  values(v_store,v_branch,v_owner,v_shift,10000,10000,0,'tunai','selesai',10000) returning id into v_sale;
  insert into public.sale_items(sale_id,product_id,name,qty,price,subtotal,discount_amount,line_total)
  values(v_sale,null,'Produk uji',1,10000,10000,0,10000) returning id into v_item;
  v_prefix:=left(upper(replace(v_sale::text,'-','')),8);

  perform set_config('request.jwt.claim.sub',v_cashier::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',v_cashier::text,'role','authenticated')::text,true);
  set local role authenticated;

  if exists(select 1 from public.search_sale_history(v_store,v_branch,null,null,now()-interval '1 day',now()+interval '1 day',100,0)) then
    raise exception 'Cashier history must not reveal another cashier transaction';
  end if;
  select sale_id into v_found from public.lookup_receipt_for_return(v_store,v_branch,v_prefix);
  if v_found is distinct from v_sale then raise exception 'Exact receipt lookup did not return the requested receipt'; end if;

  v_return:=public.request_sale_return(v_sale,
    jsonb_build_array(jsonb_build_object('sale_item_id',v_item,'quantity',1,'condition','rusak')),
    'S06 receipt lookup acceptance');
  select requested_by,status into v_requested_by,v_status from public.sale_returns where id=v_return;
  if v_requested_by<>v_cashier or v_status<>'menunggu' then
    raise exception 'Cashier return must be pending manager approval';
  end if;

  begin
    perform * from public.lookup_receipt_for_return(v_store,gen_random_uuid(),v_prefix);
    raise exception 'Lookup from an unassigned branch must be denied';
  exception when insufficient_privilege then null;
  end;

  if has_function_privilege('anon','public.lookup_receipt_for_return(uuid,uuid,text)','EXECUTE') then
    raise exception 'Anon must not execute cashier receipt lookup';
  end if;
end;
$test$;
reset role;
rollback;
