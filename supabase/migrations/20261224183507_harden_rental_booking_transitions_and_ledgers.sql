create or replace function private.prepare_rental_booking()
returns trigger language plpgsql security definer set search_path = ''
as $function$
declare v_asset public.rental_assets%rowtype; v_units numeric; v_transition_allowed boolean := false;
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
    if new.status <> old.status then
      v_transition_allowed := (old.status='pending' and new.status in ('confirmed','cancelled')) or
        (old.status='confirmed' and new.status in ('ongoing','cancelled')) or (old.status='ongoing' and new.status='completed');
      if not v_transition_allowed then raise exception 'Perubahan status booking tidak diizinkan' using errcode='23514'; end if;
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

create or replace function private.guard_rental_asset_status()
returns trigger language plpgsql security definer set search_path = ''
as $function$
begin
  if new.status in ('maintenance','inactive') and old.status is distinct from new.status and exists (
    select 1 from public.rental_bookings b where b.asset_id=new.id and b.store_id=new.store_id
      and b.status in ('pending','confirmed','ongoing') and b.ends_at > now()
  ) then raise exception 'Aset masih memiliki booking aktif atau mendatang. Selesaikan atau batalkan booking terlebih dahulu.' using errcode='23514'; end if;
  new.updated_at := now(); return new;
end;
$function$;
revoke all on function private.guard_rental_asset_status() from public,anon,authenticated;
drop trigger if exists guard_rental_asset_status on public.rental_assets;
create trigger guard_rental_asset_status before update of status on public.rental_assets for each row execute function private.guard_rental_asset_status();

revoke update,delete on public.rental_payments from authenticated;
drop policy if exists rental_payments_write on public.rental_payments;
drop policy if exists rental_payments_insert on public.rental_payments;
create policy rental_payments_insert on public.rental_payments for insert to authenticated with check (store_id in (select private.manager_store_ids()));
drop policy if exists rental_bookings_write on public.rental_bookings;
drop policy if exists rental_bookings_insert on public.rental_bookings;
drop policy if exists rental_bookings_update on public.rental_bookings;
create policy rental_bookings_insert on public.rental_bookings for insert to authenticated with check (store_id in (select private.manager_store_ids()));
create policy rental_bookings_update on public.rental_bookings for update to authenticated using (store_id in (select private.manager_store_ids())) with check (store_id in (select private.manager_store_ids()));
