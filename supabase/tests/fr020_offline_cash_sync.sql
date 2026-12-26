begin;
do $$
begin
 if position('Total transaksi berubah sejak transaksi offline dibuat' in pg_get_functiondef('private.sync_offline_cash_sale_internal(uuid,uuid,uuid,jsonb,numeric,uuid,jsonb,timestamptz)'::regprocedure))=0 then raise exception 'offline total snapshot guard missing'; end if;
 if position('status not in (''conflict'',''failed'')' in pg_get_functiondef('private.resolve_offline_sale_conflict_internal(uuid,text,text)'::regprocedure))=0 then raise exception 'failed offline sale resolution missing'; end if;
end $$;
rollback;