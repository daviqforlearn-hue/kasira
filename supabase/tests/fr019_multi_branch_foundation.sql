begin;
do $$
begin
 if not exists(select 1 from pg_indexes where schemaname='public' and indexname='cashier_shifts_one_open_per_branch_cashier') then raise exception 'branch-scoped open shift index missing'; end if;
 if position('private.current_branch_id(p_store_id)' in pg_get_functiondef('public.adjust_stock(uuid,uuid,integer,text)'::regprocedure))=0 then raise exception 'adjust stock branch filter missing'; end if;
 if position('private.current_branch_id(p_store_id)' in pg_get_functiondef('public.stocktake_product(uuid,uuid,integer,text)'::regprocedure))=0 then raise exception 'stocktake branch filter missing'; end if;
 if position('user_can_access_branch(v_sale.branch_id' in pg_get_functiondef('public.resolve_sale_return(uuid,boolean,boolean)'::regprocedure))=0 then raise exception 'return branch authorization missing'; end if;
 if position('v_sale.branch_id' in pg_get_functiondef('public.expire_pending_sales()'::regprocedure))=0 then raise exception 'expiry branch context missing'; end if;
end $$;
rollback;