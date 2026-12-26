begin;
do $$
begin
 if position('Total transaksi berubah sejak transaksi offline dibuat' in pg_get_functiondef('public.sync_offline_cash_sale(uuid,uuid,uuid,jsonb,numeric,uuid,jsonb,timestamptz)'::regprocedure))=0 then raise exception 'offline total snapshot guard missing'; end if;
 if position('status not in (''conflict'',''failed'')' in pg_get_functiondef('public.resolve_offline_sale_conflict(uuid,text,text)'::regprocedure))=0 then raise exception 'failed offline sale resolution missing'; end if;
end $$;
rollback;