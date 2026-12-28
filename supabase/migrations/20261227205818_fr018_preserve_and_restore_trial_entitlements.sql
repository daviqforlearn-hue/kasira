-- FR-018 follow-up: preserve which resources were paused by trial expiry
-- so a later paid upgrade can restore them without reactivating manually disabled users.
alter table public.store_branches add column if not exists trial_deactivated_at timestamptz;
alter table public.branch_members add column if not exists trial_deactivated_at timestamptz;
alter table public.store_members add column if not exists trial_deactivated_at timestamptz;

create or replace function private.expire_store_trials()
returns integer
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_expired_ids uuid[];
  v_expired integer := 0;
begin
  with expired as (
    update public.stores
    set plan='gratis',trial_status='expired'
    where trial_status='active' and trial_ends_at<=now()
    returning id
  )
  select coalesce(array_agg(id),'{}'::uuid[]),count(*)::integer
    into v_expired_ids,v_expired
  from expired;

  if v_expired=0 then return 0; end if;

  update public.store_branches b
  set active=false,trial_deactivated_at=now()
  where b.store_id=any(v_expired_ids)
    and b.active and not b.is_primary;

  with ranked_cashiers as (
    select m.id,row_number() over(partition by m.store_id order by m.created_at,m.user_id) as position
    from public.store_members m
    where m.store_id=any(v_expired_ids)
      and m.role='kasir' and m.active
  )
  update public.store_members m
  set active=false,trial_deactivated_at=now()
  from ranked_cashiers r
  where m.id=r.id and r.position>1;

  update public.branch_members bm
  set active=false,trial_deactivated_at=now()
  where bm.active
    and (
      exists (
        select 1 from public.store_branches b
        where b.id=bm.branch_id and b.store_id=bm.store_id
          and b.trial_deactivated_at is not null
      )
      or exists (
        select 1 from public.store_members m
        where m.store_id=bm.store_id and m.user_id=bm.user_id
          and m.role='kasir' and m.trial_deactivated_at is not null
      )
    );

  update public.user_branch_preferences p
  set branch_id=b.id,updated_at=now()
  from public.store_branches b
  where b.store_id=p.store_id and b.is_primary and b.active
    and p.store_id=any(v_expired_ids)
    and (
      exists(select 1 from public.stores s where s.id=p.store_id and s.owner_id=p.user_id)
      or exists(select 1 from public.branch_members bm where bm.store_id=p.store_id and bm.branch_id=b.id and bm.user_id=p.user_id and bm.active)
    );

  delete from public.user_branch_preferences p
  where p.store_id=any(v_expired_ids)
    and not exists(select 1 from public.store_branches b where b.id=p.branch_id and b.store_id=p.store_id and b.active);

  return v_expired;
end;
$function$;
revoke all on function private.expire_store_trials() from public,anon,authenticated;
grant execute on function private.expire_store_trials() to service_role;

create or replace function private.restore_trial_resources(p_store_id uuid)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_plan text;
  v_active_branches integer;
  v_restore_branches integer;
begin
  select plan into v_plan from public.stores where id=p_store_id for update;
  if v_plan not in ('toko','multi') then
    raise exception 'Paket berbayar yang valid diperlukan untuk memulihkan akses trial';
  end if;

  if v_plan='multi' then
    select count(*) into v_active_branches from public.store_branches
    where store_id=p_store_id and active;
    select count(*) into v_restore_branches from public.store_branches
    where store_id=p_store_id and trial_deactivated_at is not null;
    if v_active_branches+v_restore_branches>5 then
      raise exception 'Pemulihan melebihi batas 5 cabang paket Multi-cabang';
    end if;
    update public.store_branches
    set active=true,trial_deactivated_at=null
    where store_id=p_store_id and trial_deactivated_at is not null;
  end if;

  update public.store_members
  set active=true,trial_deactivated_at=null
  where store_id=p_store_id and trial_deactivated_at is not null;

  update public.branch_members bm
  set active=true,trial_deactivated_at=null
  where bm.store_id=p_store_id
    and bm.trial_deactivated_at is not null
    and exists(
      select 1 from public.store_branches b
      where b.id=bm.branch_id and b.store_id=bm.store_id and b.active
    )
    and exists(
      select 1 from public.store_members m
      where m.store_id=bm.store_id and m.user_id=bm.user_id and m.active
    );
end;
$function$;
revoke all on function private.restore_trial_resources(uuid) from public,anon,authenticated;
grant execute on function private.restore_trial_resources(uuid) to service_role;

create or replace function private.restore_trial_resources_after_upgrade()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
begin
  if old.trial_status='expired'
     and old.plan='gratis'
     and new.plan in ('toko','multi') then
    perform private.restore_trial_resources(new.id);
    update public.stores set trial_status='converted' where id=new.id and trial_status='expired';
  end if;
  return new;
end;
$function$;
revoke all on function private.restore_trial_resources_after_upgrade() from public,anon,authenticated;
drop trigger if exists restore_trial_resources_after_upgrade on public.stores;
create trigger restore_trial_resources_after_upgrade
after update of plan on public.stores
for each row execute function private.restore_trial_resources_after_upgrade();
