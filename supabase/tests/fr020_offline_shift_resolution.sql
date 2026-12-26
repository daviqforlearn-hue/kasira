begin;
do $guard$
begin
 if not exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname='reassign_offline_sale_shift' and not p.prosecdef) then raise exception 'Invoked shift reassignment RPC missing'; end if;
 if position('offline_sales' in pg_get_functiondef('public.close_cashier_shift(uuid,numeric,text)'::regprocedure))=0 then raise exception 'Shift close offline queue guard missing'; end if;
end $guard$;
rollback;