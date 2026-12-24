alter table public.stores
  add column if not exists business_type text not null default 'retail'
  check (business_type in ('retail','rental','service','general'));

create table if not exists public.rental_assets (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  asset_code text not null,
  name text not null,
  category text not null default '',
  description text not null default '',
  billing_unit text not null default 'daily' check (billing_unit in ('hourly','daily')),
  hourly_rate numeric(14,2) not null default 0 check (hourly_rate >= 0),
  daily_rate numeric(14,2) not null default 0 check (daily_rate >= 0),
  deposit_amount numeric(14,2) not null default 0 check (deposit_amount >= 0),
  status text not null default 'available' check (status in ('available','maintenance','inactive')),
  condition_note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(store_id, asset_code)
);
create index if not exists rental_assets_store_status_idx on public.rental_assets(store_id,status);

create table if not exists public.rental_bookings (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  asset_id uuid not null references public.rental_assets(id) on delete restrict,
  booking_code text not null,
  customer_name text not null,
  customer_phone text not null default '',
  customer_email text not null default '',
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status text not null default 'pending' check (status in ('pending','confirmed','ongoing','completed','cancelled')),
  billing_unit text not null check (billing_unit in ('hourly','daily')),
  hourly_rate_snapshot numeric(14,2) not null default 0,
  daily_rate_snapshot numeric(14,2) not null default 0,
  deposit_snapshot numeric(14,2) not null default 0,
  rental_total numeric(14,2) not null default 0,
  notes text not null default '',
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(store_id,booking_code),
  check (ends_at > starts_at),
  check (rental_total >= 0)
);
create index if not exists rental_bookings_store_period_idx on public.rental_bookings(store_id,starts_at,ends_at);
create index if not exists rental_bookings_asset_period_idx on public.rental_bookings(asset_id,starts_at,ends_at);

create table if not exists public.rental_payments (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  booking_id uuid not null references public.rental_bookings(id) on delete restrict,
  amount numeric(14,2) not null check (amount > 0),
  method text not null check (method in ('cash','transfer','qris','card','other')),
  status text not null default 'confirmed' check (status in ('pending','confirmed','refunded','failed')),
  reference text not null default '',
  paid_at timestamptz,
  recorded_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists rental_payments_booking_idx on public.rental_payments(booking_id,status);

create table if not exists public.rental_maintenance (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  asset_id uuid not null references public.rental_assets(id) on delete restrict,
  title text not null,
  description text not null default '',
  cost numeric(14,2) not null default 0 check (cost >= 0),
  starts_at timestamptz not null default now(),
  completed_at timestamptz,
  status text not null default 'scheduled' check (status in ('scheduled','in_progress','completed','cancelled')),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists rental_maintenance_asset_idx on public.rental_maintenance(asset_id,starts_at desc);

create or replace function private.prepare_rental_booking()
returns trigger language plpgsql security definer set search_path = ''
as $function$
declare
  v_asset public.rental_assets%rowtype;
  v_units numeric;
begin
  if new.ends_at <= new.starts_at then
    raise exception 'Tanggal selesai harus setelah tanggal mulai' using errcode='23514';
  end if;
  select * into v_asset from public.rental_assets
  where id=new.asset_id and store_id=new.store_id
  for update;
  if not found or v_asset.status <> 'available' then
    raise exception 'Aset tidak tersedia atau bukan milik usaha ini' using errcode='23514';
  end if;
  if new.status in ('pending','confirmed','ongoing') and exists (
    select 1 from public.rental_bookings b
    where b.asset_id=new.asset_id and b.store_id=new.store_id
      and b.id is distinct from new.id
      and b.status in ('pending','confirmed','ongoing')
      and tstzrange(b.starts_at,b.ends_at,'[)') && tstzrange(new.starts_at,new.ends_at,'[)')
  ) then
    raise exception 'Aset sudah memiliki booking pada rentang waktu tersebut' using errcode='23P01';
  end if;
  if tg_op='INSERT' then
    new.created_by := (select auth.uid());
    if coalesce(new.booking_code,'')='' then
      new.booking_code := 'RNT-' || upper(substr(replace(gen_random_uuid()::text,'-',''),1,10));
    end if;
    new.billing_unit := v_asset.billing_unit;
    new.hourly_rate_snapshot := v_asset.hourly_rate;
    new.daily_rate_snapshot := v_asset.daily_rate;
    new.deposit_snapshot := v_asset.deposit_amount;
  else
    new.updated_at := now();
    if new.store_id <> old.store_id or new.asset_id <> old.asset_id then
      raise exception 'Usaha dan aset booking tidak boleh dipindahkan' using errcode='23514';
    end if;
  end if;
  if new.billing_unit='hourly' then
    v_units := greatest(1,ceil(extract(epoch from (new.ends_at-new.starts_at))/3600));
    new.rental_total := v_units * new.hourly_rate_snapshot;
  else
    v_units := greatest(1,ceil(extract(epoch from (new.ends_at-new.starts_at))/86400));
    new.rental_total := v_units * new.daily_rate_snapshot;
  end if;
  return new;
end;
$function$;
revoke all on function private.prepare_rental_booking() from public,anon,authenticated;
drop trigger if exists prepare_rental_booking on public.rental_bookings;
create trigger prepare_rental_booking before insert or update on public.rental_bookings
for each row execute function private.prepare_rental_booking();

create or replace function private.guard_rental_payment()
returns trigger language plpgsql security definer set search_path = ''
as $function$
declare v_booking public.rental_bookings%rowtype; v_paid numeric;
begin
  select * into v_booking from public.rental_bookings
  where id=new.booking_id and store_id=new.store_id for update;
  if not found then raise exception 'Booking tidak ditemukan pada usaha ini' using errcode='23503'; end if;
  if new.status='confirmed' then
    select coalesce(sum(p.amount),0) into v_paid from public.rental_payments p
    where p.booking_id=new.booking_id and p.status='confirmed' and p.id is distinct from new.id;
    if v_paid + new.amount > v_booking.rental_total + v_booking.deposit_snapshot then
      raise exception 'Pembayaran melebihi total sewa dan deposit' using errcode='23514';
    end if;
    new.paid_at := coalesce(new.paid_at,now());
  end if;
  return new;
end;
$function$;
revoke all on function private.guard_rental_payment() from public,anon,authenticated;
drop trigger if exists guard_rental_payment on public.rental_payments;
create trigger guard_rental_payment before insert or update on public.rental_payments
for each row execute function private.guard_rental_payment();

alter table public.rental_assets enable row level security;
alter table public.rental_bookings enable row level security;
alter table public.rental_payments enable row level security;
alter table public.rental_maintenance enable row level security;
revoke all on public.rental_assets,public.rental_bookings,public.rental_payments,public.rental_maintenance from anon,authenticated;
grant select,insert,update,delete on public.rental_assets,public.rental_bookings,public.rental_payments,public.rental_maintenance to authenticated;
drop policy if exists rental_assets_read on public.rental_assets;
create policy rental_assets_read on public.rental_assets for select to authenticated using (store_id in (select private.member_store_ids()));
drop policy if exists rental_assets_write on public.rental_assets;
create policy rental_assets_write on public.rental_assets for all to authenticated using (store_id in (select private.manager_store_ids())) with check (store_id in (select private.manager_store_ids()));
drop policy if exists rental_bookings_read on public.rental_bookings;
create policy rental_bookings_read on public.rental_bookings for select to authenticated using (store_id in (select private.member_store_ids()));
drop policy if exists rental_bookings_write on public.rental_bookings;
create policy rental_bookings_write on public.rental_bookings for all to authenticated using (store_id in (select private.manager_store_ids())) with check (store_id in (select private.manager_store_ids()));
drop policy if exists rental_payments_read on public.rental_payments;
create policy rental_payments_read on public.rental_payments for select to authenticated using (store_id in (select private.member_store_ids()));
drop policy if exists rental_payments_write on public.rental_payments;
create policy rental_payments_write on public.rental_payments for all to authenticated using (store_id in (select private.manager_store_ids())) with check (store_id in (select private.manager_store_ids()));
drop policy if exists rental_maintenance_read on public.rental_maintenance;
create policy rental_maintenance_read on public.rental_maintenance for select to authenticated using (store_id in (select private.member_store_ids()));
drop policy if exists rental_maintenance_write on public.rental_maintenance;
create policy rental_maintenance_write on public.rental_maintenance for all to authenticated using (store_id in (select private.manager_store_ids())) with check (store_id in (select private.manager_store_ids()));
grant usage on schema private to authenticated;
