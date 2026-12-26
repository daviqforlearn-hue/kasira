begin;
do $$
begin
 if position('branch_id = private.current_branch_id' in pg_get_functiondef('public.create_pending_sale(jsonb,uuid,uuid,uuid)'::regprocedure))=0 then raise exception 'pending sale branch check missing'; end if;
 if position('user_can_access_branch(v_sale.branch_id' in pg_get_functiondef('public.confirm_pending_sale(uuid,numeric,text,boolean)'::regprocedure))=0 then raise exception 'pending confirmation branch check missing'; end if;
 if position('private.current_branch_id(p_store_id)' in pg_get_functiondef('public.list_low_stock_products(uuid)'::regprocedure))=0 then raise exception 'low stock branch filter missing'; end if;
end $$;
rollback;