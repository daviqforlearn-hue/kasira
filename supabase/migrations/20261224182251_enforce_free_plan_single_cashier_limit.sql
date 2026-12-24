create or replace function private.enforce_free_plan_single_cashier()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_plan text;
  v_active_cashiers integer;
begin
  if new.role <> 'kasir' or new.active is not true then
    return new;
  end if;

  -- Serialize member changes for this store to prevent concurrent over-allocation.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(new.store_id::text, 1));
  select s.plan into v_plan
  from public.stores s
  where s.id = new.store_id
  for update;

  if v_plan = 'gratis' then
    select count(*)::integer into v_active_cashiers
    from public.store_members m
    where m.store_id = new.store_id
      and m.role = 'kasir'
      and m.active = true
      and m.id is distinct from new.id;

    if v_active_cashiers >= 1 then
      raise exception 'Paket Gratis hanya mendukung 1 akun kasir aktif. Hubungi Kasira untuk mengajukan paket Toko.'
        using errcode = '23514';
    end if;
  end if;

  return new;
end;
$function$;

revoke all on function private.enforce_free_plan_single_cashier() from public, anon, authenticated;

drop trigger if exists enforce_free_plan_single_cashier on public.store_members;
create trigger enforce_free_plan_single_cashier
before insert or update of store_id, role, active
on public.store_members
for each row
execute function private.enforce_free_plan_single_cashier();
