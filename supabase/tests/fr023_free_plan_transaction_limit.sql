-- Acceptance checks for the Gratis plan transaction cap.
-- Safe to run against staging or production: read-only catalog assertions.
do $test$
declare
  v_signature text;
  v_definition text;
  v_signatures text[] := array[
    'public.create_sale(jsonb,numeric,text,uuid,uuid,uuid)',
    'public.create_pending_sale(jsonb,uuid,uuid,uuid)'
  ];
begin
  foreach v_signature in array v_signatures loop
    v_definition := lower(pg_get_functiondef(v_signature::regprocedure));
    if position('pg_advisory_xact_lock' in v_definition) = 0 then
      raise exception 'Missing per-store checkout lock in %', v_signature;
    end if;
    if position('recheck idempotency after waiting for the per-store lock' in v_definition)
      < position('pg_advisory_xact_lock' in v_definition)
      or position('select id into v_sale' in substring(v_definition from position('pg_advisory_xact_lock' in v_definition))) = 0 then
      raise exception 'Idempotency is not rechecked after the per-store lock in %', v_signature;
    end if;
    if position('v_monthly_transactions >= 300' in v_definition) = 0 then
      raise exception 'Missing 300-transaction cap in %', v_signature;
    end if;
    if position('asia/jakarta' in v_definition) = 0 then
      raise exception 'Missing WIB monthly boundary in %', v_signature;
    end if;
    if position('status <> ''dibatalkan''' in v_definition) = 0 then
      raise exception 'Cancelled transactions are not excluded in %', v_signature;
    end if;
    if position('v_plan = ''gratis''' in v_definition) = 0 then
      raise exception 'Plan check is missing in %', v_signature;
    end if;
  end loop;

  v_definition := lower(pg_get_functiondef('private.enforce_free_plan_single_cashier()'::regprocedure));
  if position('pg_advisory_xact_lock' in v_definition) = 0
    or position('v_active_cashiers >= 1' in v_definition) = 0
    or position('v_plan = ''gratis''' in v_definition) = 0 then
    raise exception 'Gratis cashier limit trigger is missing its concurrency or plan guard';
  end if;
  if not exists (
    select 1 from pg_trigger
    where tgname = 'enforce_free_plan_single_cashier'
      and tgrelid = 'public.store_members'::regclass
      and not tgisinternal
  ) then
    raise exception 'Gratis cashier limit trigger is not installed';
  end if;
end;
$test$;
