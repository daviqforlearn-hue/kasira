-- Kasira security acceptance: exposed SECURITY DEFINER RPCs
-- Run against Staging. These RPCs intentionally remain callable by authenticated
-- users, but every function must reject anon and pin an empty search_path.
do $$
declare
  v record;
begin
  for v in
    select p.oid, p.proname, pg_get_function_identity_arguments(p.oid) as args,
           p.proconfig
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.prosecdef
      and p.proname in (
        'adjust_stock',
        'cancel_pending_sale',
        'close_cashier_shift',
        'confirm_pending_sale',
        'create_pending_sale',
        'create_sale',
        'open_cashier_shift',
        'lookup_receipt_for_return',
        'request_cancel',
        'request_sale_return',
        'resolve_cancel',
        'resolve_sale_return',
        'stocktake_product'
      )
  loop
    if has_function_privilege('anon', v.oid, 'EXECUTE') then
      raise exception 'SECURITY FAILURE: anon can execute public.%(%)', v.proname, v.args;
    end if;
    if not has_function_privilege('authenticated', v.oid, 'EXECUTE') then
      raise exception 'FUNCTIONAL FAILURE: authenticated cannot execute public.%(%)', v.proname, v.args;
    end if;
    if not coalesce(v.proconfig @> array['search_path=""'], false) then
      raise exception 'SECURITY FAILURE: public.%(%) does not pin an empty search_path', v.proname, v.args;
    end if;
  end loop;
end;
$$;
