-- Branch-aware pending-sale lifecycle and low-stock reporting.
do $$
declare v_def text; v_old text;
begin
 select pg_get_functiondef('public.create_pending_sale(jsonb,uuid,uuid,uuid)'::regprocedure) into v_def;
 v_old:='where store_id = p_store_id' || chr(10) || '    and cashier_id = auth.uid()' || chr(10) || '    and status = ''open''';
 if position(v_old in v_def)=0 then raise exception 'create_pending_sale shift query changed'; end if;
 v_def:=replace(v_def,v_old,'where store_id = p_store_id' || chr(10) || '    and branch_id = private.current_branch_id(p_store_id)' || chr(10) || '    and cashier_id = auth.uid()' || chr(10) || '    and status = ''open''');
 v_old:='where id = v_item.product_id and store_id = p_store_id';
 if length(v_def)-length(replace(v_def,v_old,'')) < length(v_old)*2 then raise exception 'create_pending_sale product query changed'; end if;
 v_def:=replace(v_def,v_old,'where id = v_item.product_id and store_id = p_store_id and branch_id = private.current_branch_id(p_store_id)');
 execute v_def;

 select pg_get_functiondef('public.confirm_pending_sale(uuid,numeric,text,boolean)'::regprocedure) into v_def;
 v_old:='if not found or v_sale.store_id not in (select private.member_store_ids()) then';
 if position(v_old in v_def)=0 then raise exception 'confirm_pending_sale authorization anchor changed'; end if;
 v_def:=replace(v_def,v_old,'if not found or v_sale.store_id not in (select private.member_store_ids()) or not private.user_can_access_branch(v_sale.branch_id,false) then');
 v_old:='if not exists (\n    select 1 from public.cashier_shifts';
 v_old:=replace(v_old,'\n',chr(10));
 if position(v_old in v_def)=0 then raise exception 'confirm_pending_sale shift anchor changed'; end if;
 v_def:=replace(v_def,v_old,'perform set_config(''app.branch_id'',v_sale.branch_id::text,true);' || chr(10) || v_old);
 execute v_def;

 select pg_get_functiondef('public.list_low_stock_products(uuid)'::regprocedure) into v_def;
 v_old:='where p.store_id = p_store_id';
 if position(v_old in v_def)=0 then raise exception 'low stock branch anchor changed'; end if;
 v_def:=replace(v_def,v_old,'where p.store_id = p_store_id and p.branch_id = private.current_branch_id(p_store_id)');
 execute v_def;
end $$;

-- Validate stored offline price/cost and tax/member pricing policy before creating the sale.
do $$
declare v_def text; v_anchor text;
begin
 select pg_get_functiondef('public.sync_offline_cash_sale(uuid,uuid,uuid,jsonb,numeric,uuid,jsonb,timestamptz)'::regprocedure) into v_def;
 v_anchor:='perform set_config(''app.branch_id'',p_branch_id::text,true);';
 if position(v_anchor in v_def)=0 then raise exception 'offline sync pricing anchor changed'; end if;
 v_def:=replace(v_def,v_anchor,
 'if exists(select 1 from public.products p join jsonb_array_elements(coalesce(p_snapshot->''items'',''[]''::jsonb)) z(value) on z.value->>''product_id''=p.id::text where p.store_id=v_store and p.branch_id=p_branch_id and (p.cost<>coalesce((z.value->>''cost'')::numeric,-1))) then v_reason:=''Harga modal berubah sejak transaksi dibuat; perlu pemeriksaan admin.''; end if;' || chr(10) ||
 'if v_reason='''' and exists(select 1 from public.stores s where s.id=v_store and (coalesce((p_snapshot->>''tax_enabled'')::boolean,false)<>s.tax_enabled or coalesce((p_snapshot->>''tax_rate'')::numeric,0)<>case when s.tax_enabled then s.tax_rate else 0 end or coalesce((p_snapshot->>''rounding_increment'')::integer,1)<>s.rounding_increment or coalesce(p_snapshot->>''rounding_mode'',''nearest'')<>s.rounding_mode)) then v_reason:=''Pengaturan pajak atau pembulatan berubah sejak transaksi dibuat.''; end if;' || chr(10) ||
 'if v_reason='''' and p_customer_id is not null and not exists(select 1 from public.customers c where c.id=p_customer_id and c.store_id=v_store and c.active and c.discount_percent=coalesce((p_snapshot->>''discount_percent'')::numeric,0)) then v_reason:=''Diskon pelanggan berubah sejak transaksi dibuat.''; end if;' || chr(10) || v_anchor);
 execute v_def;
end $$;
