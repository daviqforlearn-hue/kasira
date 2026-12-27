-- Enforce branch/cashier entitlements on every manual plan downgrade,
-- not only on trial expiry. Paused records remain recoverable on a later upgrade.
create or replace function private.pause_store_plan_resources(p_store_id uuid,p_plan text)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
begin
  if p_plan not in ('gratis','toko') then return; end if;

  update public.store_branches
  set active=false,trial_deactivated_at=coalesce(trial_deactivated_at,now())
  where store_id=p_store_id and active and not is_primary;

  if p_plan='gratis' then
    with ranked_cashiers as (
      select m.id,row_number() over(partition by m.store_id order by m.created_at,m.user_id) as position
      from public.store_members m
      where m.store_id=p_store_id and m.role='kasir' and m.active
    )
    update public.store_members m
    set active=false,trial_deactivated_at=coalesce(m.trial_deactivated_at,now())
    from ranked_cashiers r
    where m.id=r.id and r.position>1;
  end if;

  update public.branch_members bm
  set active=false,trial_deactivated_at=coalesce(bm.trial_deactivated_at,now())
  where bm.store_id=p_store_id and bm.active
    and (
      exists(select 1 from public.store_branches b where b.id=bm.branch_id and b.store_id=bm.store_id and not b.active)
      or exists(select 1 from public.store_members m where m.store_id=bm.store_id and m.user_id=bm.user_id and m.role='kasir' and not m.active)
    );
end;
$function$;
revoke all on function private.pause_store_plan_resources(uuid,text) from public,anon,authenticated;
grant execute on function private.pause_store_plan_resources(uuid,text) to service_role;

create or replace function private.enforce_plan_limits_after_change()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
begin
  if new.plan is distinct from old.plan and new.plan in ('gratis','toko') then
    perform private.pause_store_plan_resources(new.id,new.plan);
  end if;
  return new;
end;
$function$;
revoke all on function private.enforce_plan_limits_after_change() from public,anon,authenticated;
drop trigger if exists enforce_plan_limits_after_change on public.stores;
create trigger enforce_plan_limits_after_change
after update of plan on public.stores
for each row execute function private.enforce_plan_limits_after_change();
