create or replace function private.guard_rental_payment()
returns trigger language plpgsql security definer set search_path = ''
as $function$
declare
  v_booking public.rental_bookings%rowtype;
  v_paid numeric;
begin
  select * into v_booking
  from public.rental_bookings
  where id = new.booking_id and store_id = new.store_id
  for update;

  if not found then
    raise exception 'Booking tidak ditemukan pada usaha ini' using errcode='23503';
  end if;

  if v_booking.status = 'cancelled' then
    raise exception 'Booking yang dibatalkan tidak menerima pembayaran baru' using errcode='23514';
  end if;

  if new.status = 'confirmed' then
    select coalesce(sum(p.amount), 0) into v_paid
    from public.rental_payments p
    where p.booking_id = new.booking_id
      and p.status = 'confirmed'
      and p.id is distinct from new.id;

    if v_paid + new.amount > v_booking.rental_total + v_booking.deposit_snapshot then
      raise exception 'Pembayaran melebihi total sewa dan deposit' using errcode='23514';
    end if;
    new.paid_at := coalesce(new.paid_at, now());
  end if;

  return new;
end;
$function$;

revoke all on function private.guard_rental_payment() from public, anon, authenticated;
