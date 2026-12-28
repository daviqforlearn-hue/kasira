-- Read-only Staging security regression check.
-- Run with the SQL editor/service role. This script does not mutate application data.
do $security_rpc$
declare
  v_fn record;
  v_body text;
  v_config text;
  v_authenticated_count integer := 0;
  v_expected_names text[] := array[
    'adjust_stock(uuid,uuid,integer,text)',
    'cancel_pending_sale(uuid,boolean,text)',
    'close_cashier_shift(uuid,numeric,text)',
    'confirm_pending_sale(uuid,numeric,text,boolean)',
    'create_pending_sale(jsonb,uuid,uuid,uuid)',
    'create_sale(jsonb,numeric,text,uuid,uuid,uuid)',
    'open_cashier_shift(uuid,numeric)',
    'lookup_receipt_for_return(uuid,uuid,text)',
    'request_cancel(uuid,text)',
    'request_sale_return(uuid,jsonb,text)',
    'resolve_cancel(uuid,boolean)',
    'resolve_sale_return(uuid,boolean,boolean)',
    'stocktake_product(uuid,uuid,integer,text)'
  ];
  v_expected text;
begin
  for v_fn in
    select p.oid, p.oid::regprocedure::text as signature, p.proconfig
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prosecdef
  loop
    v_config := coalesce(array_to_string(v_fn.proconfig, ','), '');
    if position('search_path=""' in v_config) = 0 then
      raise exception 'SECURITY DEFINER function % does not pin an empty search_path', v_fn.signature;
    end if;
    if has_function_privilege('anon', v_fn.oid, 'EXECUTE') then
      raise exception 'SECURITY DEFINER function % is executable by anon', v_fn.signature;
    end if;

    if has_function_privilege('authenticated', v_fn.oid, 'EXECUTE') then
      v_authenticated_count := v_authenticated_count + 1;
      v_body := lower(pg_get_functiondef(v_fn.oid));
      if position('auth.uid()' in v_body) = 0 then
        raise exception 'Authenticated SECURITY DEFINER RPC % lacks an auth.uid() guard', v_fn.signature;
      end if;

      if position('private.member_store_ids()' in v_body) = 0
         and position('private.manager_store_ids()' in v_body) = 0
         and not (position('public.stores' in v_body) > 0
                  and position('store_members' in v_body) > 0) then
        raise exception 'Authenticated SECURITY DEFINER RPC % lacks a visible tenant/role guard', v_fn.signature;
      end if;
    end if;
  end loop;

  if v_authenticated_count <> cardinality(v_expected_names) then
    raise exception 'Expected % authenticated SECURITY DEFINER RPCs, found %',
      cardinality(v_expected_names), v_authenticated_count;
  end if;

  foreach v_expected in array v_expected_names loop
    if to_regprocedure('public.' || v_expected) is null then
      raise exception 'Expected authenticated RPC is missing: %', v_expected;
    end if;
  end loop;

  if has_function_privilege('authenticated', 'public.create_receipt_share_atomic(uuid,uuid,uuid,text,timestamp with time zone)', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.expire_pending_sales()', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.login_lockout_check(text)', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.login_record_failure(text)', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.login_record_success(text)', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.handle_new_user()', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.record_product_opening_stock()', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.record_receipt_print(uuid)', 'EXECUTE') then
    raise exception 'A service/trigger-only SECURITY DEFINER function is executable by authenticated';
  end if;
end;
$security_rpc$;
