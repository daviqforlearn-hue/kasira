create table if not exists public.rental_refunds (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  payment_id uuid not null references public.rental_payments(id) on delete restrict,
  amount numeric(14,2) not null check (amount > 0),
  method text not null check (method in ('cash','transfer','other')),
  reference text not null default '',
  reason text not null default '',
  recorded_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists rental_refunds_payment_idx on public.rental_refunds(payment_id);
create or replace function private.guard_rental_refund()
returns trigger language plpgsql security definer set search_path = ''
as $function$
declare v_payment public.rental_payments%rowtype; v_refunded numeric;
begin
  select * into v_payment from public.rental_payments where id=new.payment_id and store_id=new.store_id for update;
  if not found or v_payment.status <> 'confirmed' then raise exception 'Pembayaran asal tidak ditemukan atau belum dikonfirmasi' using errcode='23514'; end if;
  select coalesce(sum(r.amount),0) into v_refunded from public.rental_refunds r where r.payment_id=new.payment_id;
  if v_refunded + new.amount > v_payment.amount then raise exception 'Total pengembalian dana melebihi pembayaran asal' using errcode='23514'; end if;
  new.recorded_by := (select auth.uid()); return new;
end;
$function$;
revoke all on function private.guard_rental_refund() from public,anon,authenticated;
drop trigger if exists guard_rental_refund on public.rental_refunds;
create trigger guard_rental_refund before insert on public.rental_refunds for each row execute function private.guard_rental_refund();

create or replace function private.prepare_rental_booking()
returns trigger language plpgsql security definer set search_path = ''
as $function$
declare v_asset public.rental_assets%rowtype; v_units numeric; v_transition_allowed boolean := false; v_paid numeric; v_refunded numeric;
begin
  if new.ends_at <= new.starts_at then raise exception 'Tanggal selesai harus setelah tanggal mulai' using errcode='23514'; end if;
  select * into v_asset from public.rental_assets where id=new.asset_id and store_id=new.store_id for update;
  if not found or v_asset.status <> 'available' then raise exception 'Aset tidak tersedia atau bukan milik usaha ini' using errcode='23514'; end if;
  if tg_op='INSERT' then
    new.created_by := (select auth.uid());
    if coalesce(new.booking_code,'')='' then new.booking_code := 'RNT-' || upper(substr(replace(gen_random_uuid()::text,'-',''),1,10)); end if;
    new.billing_unit := v_asset.billing_unit; new.hourly_rate_snapshot := v_asset.hourly_rate;
    new.daily_rate_snapshot := v_asset.daily_rate; new.deposit_snapshot := v_asset.deposit_amount;
  else
    new.updated_at := now();
    if new.store_id <> old.store_id or new.asset_id <> old.asset_id then raise exception 'Usaha dan aset booking tidak boleh dipindahkan' using errcode='23514'; end if;
    if new.billing_unit is distinct from old.billing_unit or new.hourly_rate_snapshot is distinct from old.hourly_rate_snapshot
      or new.daily_rate_snapshot is distinct from old.daily_rate_snapshot or new.deposit_snapshot is distinct from old.deposit_snapshot
      or new.booking_code is distinct from old.booking_code or new.created_by is distinct from old.created_by then
      raise exception 'Snapshot tarif dan identitas booking tidak dapat diubah' using errcode='23514';
    end if;
    if new.status <> old.status then
      v_transition_allowed := (old.status='pending' and new.status in ('confirmed','cancelled')) or
        (old.status='confirmed' and new.status in ('ongoing','cancelled')) or (old.status='ongoing' and new.status='completed');
      if not v_transition_allowed then raise exception 'Perubahan status booking tidak diizinkan' using errcode='23514'; end if;
      if new.status='cancelled' then
        select coalesce(sum(p.amount),0) into v_paid from public.rental_payments p where p.booking_id=old.id and p.status='confirmed';
        select coalesce(sum(r.amount),0) into v_refunded from public.rental_refunds r join public.rental_payments p on p.id=r.payment_id where p.booking_id=old.id;
        if v_refunded < v_paid then raise exception 'Dana booking harus dikembalikan penuh sebelum pembatalan' using errcode='23514'; end if;
      end if;
    end if;
  end if;
  if new.status in ('pending','confirmed','ongoing') and exists (
    select 1 from public.rental_bookings b where b.asset_id=new.asset_id and b.store_id=new.store_id
      and b.id is distinct from new.id and b.status in ('pending','confirmed','ongoing')
      and tstzrange(b.starts_at,b.ends_at,'[)') && tstzrange(new.starts_at,new.ends_at,'[)')
  ) then raise exception 'Aset sudah memiliki booking pada rentang waktu tersebut' using errcode='23P01'; end if;
  if new.billing_unit='hourly' then v_units := greatest(1,ceil(extract(epoch from (new.ends_at-new.starts_at))/3600));
  else v_units := greatest(1,ceil(extract(epoch from (new.ends_at-new.starts_at))/86400)); end if;
  new.rental_total := v_units * case when new.billing_unit='hourly' then new.hourly_rate_snapshot else new.daily_rate_snapshot end;
  return new;
end;
$function$;
revoke all on function private.prepare_rental_booking() from public,anon,authenticated;

alter table public.rental_refunds enable row level security;
revoke all on public.rental_refunds from anon,authenticated;
grant select,insert on public.rental_refunds to authenticated;
drop policy if exists rental_refunds_read on public.rental_refunds;
create policy rental_refunds_read on public.rental_refunds for select to authenticated using (store_id in (select private.member_store_ids()));
drop policy if exists rental_refunds_insert on public.rental_refunds;
create policy rental_refunds_insert on public.rental_refunds for insert to authenticated with check (store_id in (select private.manager_store_ids()));
