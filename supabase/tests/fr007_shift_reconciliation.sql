-- FR-007 acceptance: cash shift reconciliation includes only cash sales and
-- includes cash-in/cash-out ledger movements. Fixtures are rolled back.
begin;

do $fr007$
declare
  v_user uuid := gen_random_uuid();
  v_store uuid;
  v_product uuid;
  v_shift uuid;
  v_cash_sale uuid;
  v_transfer_sale uuid;
  v_sale_item uuid;
  v_return uuid;
  v_result jsonb;
  v_expected numeric(14,2);
  v_difference numeric(14,2);
  v_status text;
begin
  perform set_config('request.jwt.claim.sub',v_user::text,true);

  insert into auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,
    raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
  values(v_user,'authenticated','authenticated',
    'fr007-'||v_user||'@example.invalid','',now(),'{}'::jsonb,
    '{"account_type":"pemilik","nama_toko":"FR007 Shift Acceptance"}'::jsonb,now(),now());

  select id into v_store from public.stores where owner_id=v_user;
  if v_store is null then raise exception 'Owner signup did not create store'; end if;
  update public.stores set payment_methods=array['tunai','transfer']::text[] where id=v_store;

  insert into public.products(store_id,sku,name,price,cost,stock,min_stock,active)
  values(v_store,'FR007-'||substr(v_user::text,1,8),'FR007 Product',5000,2500,10,0,true)
  returning id into v_product;

  insert into public.cashier_shifts(store_id,cashier_id,cashier_email,opening_cash,status)
  values(v_store,v_user,'fr007@example.invalid',100000,'open')
  returning id into v_shift;

  v_cash_sale:=public.create_sale(
    jsonb_build_array(jsonb_build_object('product_id',v_product,'qty',1)),
    5000,'tunai',v_store,gen_random_uuid(),null);
  v_transfer_sale:=public.create_sale(
    jsonb_build_array(jsonb_build_object('product_id',v_product,'qty',1)),
    5000,'transfer',v_store,gen_random_uuid(),null);

  select id into v_sale_item from public.sale_items where sale_id=v_cash_sale limit 1;
  if v_sale_item is null then raise exception 'Cash sale line item missing'; end if;
  v_return:=public.request_sale_return(
    v_cash_sale,
    jsonb_build_array(jsonb_build_object('sale_item_id',v_sale_item,'quantity',1,'condition','rusak')),
    'FR-007 cash refund reconciliation');
  perform public.resolve_sale_return(v_return,true,true);

  insert into public.cashier_shift_movements(shift_id,store_id,user_id,movement_type,amount,note)
  values(v_shift,v_store,v_user,'cash_in',20000,'Uji setoran'),
        (v_shift,v_store,v_user,'cash_out',10000,'Uji pengeluaran');

  -- Expected: opening 100k + cash sale 5k + cash in 20k - manual cash out 10k - cash refund 5k.
  -- The transfer sale must not increase physical cash.
  v_result:=public.close_cashier_shift(v_shift,109000,'');
  if coalesce((v_result->>'closed')::boolean,true) then
    raise exception 'Closing with mismatch should require a note';
  end if;
  if (v_result->>'expected_cash')::numeric<>110000
     or (v_result->>'difference')::numeric<>-1000 then
    raise exception 'Unexpected mismatch calculation: %',v_result;
  end if;

  v_result:=public.close_cashier_shift(v_shift,110000,'');
  if (v_result->>'closed')::boolean is distinct from true then
    raise exception 'Exact cash reconciliation did not close: %',v_result;
  end if;

  select expected_cash,difference,status
  into v_expected,v_difference,v_status
  from public.cashier_shifts where id=v_shift;
  if v_expected<>110000 or v_difference<>0 or v_status<>'closed' then
    raise exception 'Persisted shift reconciliation mismatch: %, %, %',
      v_expected,v_difference,v_status;
  end if;
end;
$fr007$;

rollback;
