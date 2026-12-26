create table if not exists public.promotion_events (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 100),
  code text not null check (code = upper(code) and code ~ '^[A-Z0-9-]{3,20}$'),
  discount_percent numeric(5,2) not null check (discount_percent > 0 and discount_percent <= 100),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  max_redemptions integer,
  redemption_count integer not null default 0,
  active boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint promotion_events_period_valid check (ends_at > starts_at),
  constraint promotion_events_max_redemptions_valid check (max_redemptions is null or max_redemptions > 0),
  constraint promotion_events_redemption_count_valid check (redemption_count >= 0)
);

create unique index if not exists promotion_events_store_code_unique
  on public.promotion_events(store_id, code);
create index if not exists promotion_events_store_active_period_idx
  on public.promotion_events(store_id, active, starts_at, ends_at);

alter table public.promotion_events enable row level security;
revoke all on public.promotion_events from anon, authenticated;
grant select, insert, update, delete on public.promotion_events to authenticated;

drop policy if exists promotion_events_members_read on public.promotion_events;
create policy promotion_events_members_read on public.promotion_events
  for select to authenticated
  using (store_id in (select private.member_store_ids()));

drop policy if exists promotion_events_managers_insert on public.promotion_events;
create policy promotion_events_managers_insert on public.promotion_events
  for insert to authenticated
  with check (store_id in (select private.manager_store_ids()));

drop policy if exists promotion_events_managers_update on public.promotion_events;
create policy promotion_events_managers_update on public.promotion_events
  for update to authenticated
  using (store_id in (select private.manager_store_ids()))
  with check (store_id in (select private.manager_store_ids()));

drop policy if exists promotion_events_managers_delete on public.promotion_events;
create policy promotion_events_managers_delete on public.promotion_events
  for delete to authenticated
  using (store_id in (select private.manager_store_ids()));

create or replace function private.touch_promotion_event()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  new.updated_at := now();
  return new;
end;
$function$;
revoke all on function private.touch_promotion_event() from public, anon, authenticated;
drop trigger if exists promotion_events_touch_updated_at on public.promotion_events;
create trigger promotion_events_touch_updated_at
before update on public.promotion_events
for each row execute function private.touch_promotion_event();
