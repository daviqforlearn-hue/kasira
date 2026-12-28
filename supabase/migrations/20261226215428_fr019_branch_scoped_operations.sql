-- Complete branch authorization for inventory, shifts, returns and reservation lifecycle.
drop index if exists public.cashier_shifts_one_open_per_cashier;
create unique index cashier_shifts_one_open_per_branch_cashier
on public.cashier_shifts(store_id,branch_id,cashier_id)
where status='open' and cashier_id is not null;

do $$
declare d text; old text;
begin
 -- Stock adjustment and stocktake cannot mutate a product from another branch.
 select pg_get_functiondef('public.adjust_stock(uuid,uuid,integer,text)'::regprocedure) into d;
 old:='where id = p_product_id and store_id = p_store_id';
 if position(old in d)=0 then raise exception 'adjust_stock product scope anchor missing'; end if;
 d:=replace(d,old,'where id = p_product_id and store_id = p_store_id and branch_id = private.current_branch_id(p_store_id)');
 execute d;

 select pg_get_functiondef('public.stocktake_product(uuid,uuid,integer,text)'::regprocedure) into d;
 old:='where id=p_product_id and store_id=p_store_id';
 if position(old in d)=0 then raise exception 'stocktake product scope anchor missing'; end if;
 d:=replace(d,old,'where id=p_product_id and store_id=p_store_id and branch_id=private.current_branch_id(p_store_id)');
 execute d;

 select pg_get_functiondef('public.close_cashier_shift(uuid,numeric,text)'::regprocedure) into d;
 old:='if not found or v_shift.status <> ''open'' then';
 if position(old in d)=0 then raise exception 'close shift scope anchor missing'; end if;
 d:=replace(d,old,'if not found or v_shift.status <> ''open'' or not private.user_can_access_branch(v_shift.branch_id,false) then');
 execute d;

 select pg_get_functiondef('public.cancel_pending_sale(uuid,boolean,text)'::regprocedure) into d;
 old:='if not found or v_sale.store_id not in (select private.member_store_ids()) then';
 if position(old in d)=0 then raise exception 'cancel pending scope anchor missing'; end if;
 d:=replace(d,old,'if not found or v_sale.store_id not in (select private.member_store_ids()) or not private.user_can_access_branch(v_sale.branch_id,false) then');
 old:='if v_sale.cashier_id is distinct from auth.uid()';
 d:=replace(d,old,'perform set_config(''app.branch_id'',v_sale.branch_id::text,true);' || chr(10) || old);
 execute d;

 -- Request/cancel flows carry the sale's branch context through ledger writes.
 select pg_get_functiondef('public.request_cancel(uuid,text)'::regprocedure) into d;
 d:=replace(d,'  v_cashier uuid;','  v_cashier uuid;'||chr(10)||'  v_branch uuid;');
 d:=replace(d,'select store_id,status,shift_id,cashier_id'||chr(10)||'    into v_store,v_status,v_shift,v_cashier',
 'select store_id,status,shift_id,cashier_id,branch_id'||chr(10)||'    into v_store,v_status,v_shift,v_cashier,v_branch');
 old:='or v_store not in (select private.member_store_ids())';
 if position(old in d)=0 then raise exception 'request cancel membership anchor missing'; end if;
 d:=replace(d,old,old||chr(10)||'     or not private.user_can_access_branch(v_branch,false)');
 old:='  perform 1'||chr(10)||'  from public.cashier_shifts';
 d:=replace(d,old,'  perform set_config(''app.branch_id'',v_branch::text,true);'||chr(10)||old);
 execute d;

 select pg_get_functiondef('public.resolve_cancel(uuid,boolean)'::regprocedure) into d;
 d:=replace(d,'  v_total numeric(14,2);','  v_total numeric(14,2);'||chr(10)||'  v_branch uuid;');
 d:=replace(d,'select store_id,status,shift_id,method,total into v_store,v_status,v_shift,v_method,v_total',
 'select store_id,status,shift_id,method,total,branch_id into v_store,v_status,v_shift,v_method,v_total,v_branch');
 old:='or v_store not in (select private.manager_store_ids())';
 if position(old in d)=0 then raise exception 'resolve cancel manager anchor missing'; end if;
 d:=replace(d,old,old||chr(10)||'     or not private.user_can_access_branch(v_branch,true)');
 old:='  if p_setuju then';
 d:=replace(d,old,'  perform set_config(''app.branch_id'',v_branch::text,true);'||chr(10)||old);
 old:='where id=it.product_id';
 d:=replace(d,old,'where id=it.product_id and branch_id=v_branch');
 execute d;

 select pg_get_functiondef('public.request_sale_return(uuid,jsonb,text)'::regprocedure) into d;
 old:='or (v_sale.cashier_id is distinct from auth.uid()';
 if position(old in d)=0 then raise exception 'request return role anchor missing'; end if;
 d:=replace(d,old,'or not private.user_can_access_branch(v_sale.branch_id,false)'||chr(10)||'     or (v_sale.cashier_id is distinct from auth.uid()');
 old:='  select * into v_shift';
 d:=replace(d,old,'  perform set_config(''app.branch_id'',v_sale.branch_id::text,true);'||chr(10)||old);
 d:=replace(d,'where id=v_sale_item.id and sale_id=v_sale.id','where id=v_sale_item.id and sale_id=v_sale.id');
 execute d;

 select pg_get_functiondef('public.resolve_sale_return(uuid,boolean,boolean)'::regprocedure) into d;
 old:='or v_sale.store_id not in (select private.manager_store_ids()) then';
 if position(old in d)=0 then raise exception 'resolve return manager anchor missing'; end if;
 d:=replace(d,old,'or v_sale.store_id not in (select private.manager_store_ids()) or not private.user_can_access_branch(v_sale.branch_id,true) then');
 old:='  select * into v_return';
 d:=replace(d,old,'  perform set_config(''app.branch_id'',v_sale.branch_id::text,true);'||chr(10)||old);
 old:='where id=v_item.product_id and store_id=v_return.store_id';
 d:=replace(d,old,'where id=v_item.product_id and store_id=v_return.store_id and branch_id=v_sale.branch_id');
 execute d;

 -- Cron expiry uses the exact branch stored on each pending sale, not the default branch.
 select pg_get_functiondef('public.expire_pending_sales()'::regprocedure) into d;
 old:='  loop'||chr(10)||'    for v_item in';
 if position(old in d)=0 then raise exception 'expiry branch context anchor missing'; end if;
 d:=replace(d,old,'  loop'||chr(10)||'    perform set_config(''app.branch_id'',v_sale.branch_id::text,true);'||chr(10)||'    for v_item in');
 old:='and p.store_id = v_sale.store_id';
 if position(old in d)=0 then raise exception 'expiry product branch anchor missing'; end if;
 d:=replace(d,old,old||chr(10)||'        and p.branch_id = v_sale.branch_id');
 execute d;
end $$;
