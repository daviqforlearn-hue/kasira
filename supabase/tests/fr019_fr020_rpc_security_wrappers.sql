begin;
do $wrap$
begin
 if exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in('create_inventory_transfer','create_store_branch','set_active_branch','sync_offline_cash_sale','resolve_offline_sale_conflict') and p.prosecdef) then raise exception 'Public RPC wrappers must be SECURITY INVOKER'; end if;
 if (select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='private' and p.proname in('create_inventory_transfer_internal','create_store_branch_internal','set_active_branch_internal','sync_offline_cash_sale_internal','resolve_offline_sale_conflict_internal') and p.prosecdef)<>5 then raise exception 'Private privileged implementations missing'; end if;
end $wrap$;
rollback;