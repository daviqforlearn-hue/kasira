-- FR-018: 14-day Multi-cabang trial, no card and no automatic billing.
-- Existing stores are deliberately not enrolled; only new owner signups receive the trial.
alter table public.stores
  add column if not exists trial_started_at timestamptz,
  add column if not exists trial_ends_at timestamptz,
  add column if not exists trial_status text not null default 'none';

alter table public.stores
  drop constraint if exists stores_trial_status_check;
alter table public.stores
  add constraint stores_trial_status_check
  check (trial_status in ('none','active','expired','converted'));

alter table public.stores
  drop constraint if exists stores_trial_dates_check;
alter table public.stores
  add constraint stores_trial_dates_check
  check (
    (trial_status = 'none' and trial_started_at is null and trial_ends_at is null)
    or
    (trial_status in ('active','expired','converted') and trial_started_at is not null and trial_ends_at is not null and trial_ends_at > trial_started_at)
  );

create index if not exists stores_active_trial_expiry_idx
  on public.stores(trial_ends_at)
  where trial_status = 'active';

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_payment_methods text[] := array['tunai']::text[];
begin
  if coalesce(new.raw_user_meta_data->>'staff', '') = 'true' then return new; end if;
  if coalesce(new.raw_user_meta_data->>'account_type', '') = 'pelanggan' then return new; end if;
  if coalesce(new.raw_user_meta_data->>'account_type', '') <> 'pemilik' then
    raise exception 'Jenis akun tidak valid';
  end if;

  if jsonb_typeof(new.raw_user_meta_data->'payment_methods') = 'array' then
    select array_agg(allowed.method order by allowed.position)
      into v_payment_methods
    from unnest(array['tunai','kartu','transfer','qris']::text[]) with ordinality
      as allowed(method,position)
    where allowed.method in (
      select jsonb_array_elements_text(new.raw_user_meta_data->'payment_methods')
    );
  end if;
  if coalesce(cardinality(v_payment_methods), 0) = 0 then
    v_payment_methods := array['tunai']::text[];
  end if;

  insert into public.stores (
    owner_id,name,address,payment_methods,plan,trial_started_at,trial_ends_at,trial_status
  )
  values (
    new.id,
    left(coalesce(nullif(trim(new.raw_user_meta_data->>'nama_toko'),''),'Toko Saya'),100),
    left(coalesce(trim(new.raw_user_meta_data->>'alamat_toko'),''),250),
    v_payment_methods,
    'multi',
    now(),
    now() + interval '14 days',
    'active'
  );
  return new;
end;
$function$;

create or replace function private.expire_store_trials()
returns integer
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_expired integer := 0;
begin
  with expired as (
    update public.stores
    set plan = 'gratis',
        trial_status = 'expired'
    where trial_status = 'active'
      and trial_ends_at <= now()
    returning id
  )
  select count(*)::integer into v_expired from expired;

  if v_expired = 0 then
    return 0;
  end if;

  update public.store_branches b
  set active = false
  where b.active
    and not b.is_primary
    and exists (
      select 1 from public.stores s
      where s.id = b.store_id
        and s.trial_status = 'expired'
        and s.trial_ends_at <= now()
    );

  update public.branch_members bm
  set active = false
  where bm.active
    and exists (
      select 1 from public.store_branches b
      where b.id = bm.branch_id
        and b.store_id = bm.store_id
        and not b.active
    );

  update public.user_branch_preferences p
  set branch_id = b.id,
      updated_at = now()
  from public.store_branches b
  join public.stores s on s.id = b.store_id
  where b.store_id = p.store_id
    and b.is_primary
    and b.active
    and s.trial_status = 'expired'
    and s.trial_ends_at <= now()
    and (
      s.owner_id = p.user_id
      or exists (
        select 1 from public.branch_members bm
        where bm.store_id = p.store_id
          and bm.branch_id = b.id
          and bm.user_id = p.user_id
          and bm.active
      )
    );

  delete from public.user_branch_preferences p
  where exists (
    select 1 from public.stores s
    where s.id = p.store_id
      and s.trial_status = 'expired'
      and s.trial_ends_at <= now()
  )
  and not exists (
    select 1 from public.store_branches b
    where b.id = p.branch_id
      and b.store_id = p.store_id
      and b.active
  );

  return v_expired;
end;
$function$;

revoke all on function private.expire_store_trials() from public, anon, authenticated;
grant execute on function private.expire_store_trials() to service_role;

create or replace function private.mark_store_trial_converted()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
begin
  if old.trial_status = 'active'
     and old.trial_ends_at > now()
     and new.plan in ('toko','multi')
     and new.plan is distinct from old.plan then
    new.trial_status := 'converted';
  end if;
  return new;
end;
$function$;

revoke all on function private.mark_store_trial_converted() from public, anon, authenticated;

drop trigger if exists mark_store_trial_converted on public.stores;
create trigger mark_store_trial_converted
before update of plan on public.stores
for each row execute function private.mark_store_trial_converted();

create or replace function private.create_store_branch_internal(
  p_code text,
  p_name text,
  p_address text default ''
)
returns uuid
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_store uuid;
  v_plan text;
  v_trial_status text;
  v_trial_ends_at timestamptz;
  v_count integer;
  v_id uuid;
begin
  select s.id,s.plan,s.trial_status,s.trial_ends_at
    into v_store,v_plan,v_trial_status,v_trial_ends_at
  from public.stores s
  where s.owner_id = auth.uid()
  for update;

  if v_store is null then
    raise exception 'Hanya pemilik toko yang dapat menambah cabang' using errcode='42501';
  end if;

  if v_plan <> 'multi'
     or (v_trial_status = 'active' and v_trial_ends_at <= now()) then
    raise exception 'Paket Multi-Cabang aktif diperlukan untuk menambah cabang';
  end if;

  select count(*) into v_count
  from public.store_branches
  where store_id = v_store and active;

  if v_count >= 5 then
    raise exception 'Maksimal 5 cabang untuk paket Multi';
  end if;

  if p_code is null or p_code !~ '^[A-Za-z0-9_-]{2,20}$'
     or p_name is null or char_length(btrim(p_name)) not between 1 and 100 then
    raise exception 'Kode atau nama cabang tidak valid';
  end if;

  insert into public.store_branches(store_id,code,name,address,is_primary)
  values(v_store,upper(p_code),btrim(p_name),left(coalesce(p_address,''),250))
  returning id into v_id;

  return v_id;
end;
$function$;

revoke all on function private.create_store_branch_internal(text,text,text) from public, anon, authenticated;
grant execute on function private.create_store_branch_internal(text,text,text) to authenticated, service_role;

do $schedule$
begin
  if exists (select 1 from cron.job where jobname = 'kasira-expire-store-trials') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'kasira-expire-store-trials';
  end if;
  perform cron.schedule(
    'kasira-expire-store-trials',
    '* * * * *',
    'select private.expire_store_trials();'
  );
end;
$schedule$;
