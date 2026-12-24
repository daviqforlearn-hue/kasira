begin;
do $test$
declare
  v_owner uuid := '30000000-0000-4000-8000-000000000001';
  v_store uuid;
  v_asset uuid;
  v_booking uuid;
  v_rejected boolean := false;
  v_total numeric;
begin
  insert into auth.users (id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data)
  values(v_owner,'authenticated','authenticated','kasira-rental-test@example.invalid','',now(),'{}'::jsonb,'{"account_type":"pemilik","nama_toko":"Rental Test"}'::jsonb);
  select id into v_store from public.stores where owner_id=v_owner;
  if v_store is null then raise exception 'Signup did not create store'; end if;
  update public.stores set business_type='rental' where id=v_store;

  insert into public.rental_assets(store_id,asset_code,name,billing_unit,daily_rate,deposit_amount)
  values(v_store,'CAR-001','Mobil Test','daily',500000,100000)
  returning id into v_asset;

  insert into public.rental_bookings(store_id,asset_id,booking_code,customer_name,starts_at,ends_at,status,billing_unit)
  values(v_store,v_asset,'','Pelanggan Test','2027-01-01 08:00+07','2027-01-03 08:00+07','confirmed','daily')
  returning id,rental_total into v_booking,v_total;

  if v_total <> 1000000 then raise exception 'Daily rate snapshot calculation incorrect: %',v_total; end if;
  if not exists(select 1 from public.rental_bookings where id=v_booking and booking_code like 'RNT-%') then
    raise exception 'Booking code not generated';
  end if;

  begin
    insert into public.rental_bookings(store_id,asset_id,booking_code,customer_name,starts_at,ends_at,status,billing_unit)
    values(v_store,v_asset,'','Pelanggan Bentrok','2027-01-02 08:00+07','2027-01-04 08:00+07','confirmed','daily');
  exception when sqlstate '23P01' then v_rejected:=true;
  end;
  if not v_rejected then raise exception 'Overlapping booking was not rejected'; end if;

  v_rejected:=false;
  begin
    insert into public.rental_payments(store_id,booking_id,amount,method,status)
    values(v_store,v_booking,1200000,'transfer','confirmed');
  exception when check_violation then v_rejected:=true;
  end;
  if not v_rejected then raise exception 'Overpayment was not rejected'; end if;
  -- A future booking prevents an asset from being marked unavailable.
  v_rejected:=false;
  begin
    update public.rental_assets set status='maintenance' where id=v_asset;
  exception when check_violation then v_rejected:=true;
  end;
  if not v_rejected then raise exception 'Asset with active future booking entered maintenance'; end if;
  insert into public.rental_payments(store_id,booking_id,amount,method,status)
  values(v_store,v_booking,500000,'transfer','confirmed');

  v_rejected:=false;
  begin
    update public.rental_bookings set status='cancelled' where id=v_booking;
  exception when check_violation then v_rejected:=true;
  end;
  if not v_rejected then raise exception 'Paid booking was cancelled before full refund'; end if;

  insert into public.rental_refunds(store_id,payment_id,amount,method,reason)
  select v_store,p.id,500000,'transfer','Test refund'
  from public.rental_payments p where p.booking_id=v_booking and p.status='confirmed';

  update public.rental_bookings set status='cancelled' where id=v_booking;
  if not exists(select 1 from public.rental_bookings where id=v_booking and status='cancelled') then
    raise exception 'Booking could not be cancelled after full refund';
  end if;

  v_rejected:=false;
  begin
    insert into public.rental_payments(store_id,booking_id,amount,method,status)
    values(v_store,v_booking,10000,'cash','confirmed');
  exception when check_violation then v_rejected:=true;
  end;
  if not v_rejected then raise exception 'Payment was accepted after booking cancellation'; end if;
  insert into public.rental_payments(store_id,booking_id,amount,method,status)
  values(v_store,v_booking,500000,'transfer','confirmed');

  v_rejected:=false;
  begin
    update public.rental_bookings set status='cancelled' where id=v_booking;
  exception when check_violation then v_rejected:=true;
  end;
  if not v_rejected then raise exception 'Paid booking was cancelled before full refund'; end if;

  insert into public.rental_refunds(store_id,payment_id,amount,method,reason)
  select v_store,p.id,500000,'transfer','Test refund'
  from public.rental_payments p where p.booking_id=v_booking and p.status='confirmed';

  update public.rental_bookings set status='cancelled' where id=v_booking;
  if not exists(select 1 from public.rental_bookings where id=v_booking and status='cancelled') then
    raise exception 'Booking could not be cancelled after full refund';
  end if;

  v_rejected:=false;
  begin
    insert into public.rental_payments(store_id,booking_id,amount,method,status)
    values(v_store,v_booking,10000,'cash','confirmed');
  exception when check_violation then v_rejected:=true;
  end;
  if not v_rejected then raise exception 'Payment was accepted after booking cancellation'; end if;

  if has_table_privilege('authenticated','public.rental_refunds','update')
    or has_table_privilege('authenticated','public.rental_refunds','delete') then
    raise exception 'Rental refund ledger is not append-only';
  end if;

  -- Status changes must follow the allowed lifecycle.
  v_rejected:=false;
  begin
    update public.rental_bookings set status='completed' where id=v_booking;
  exception when check_violation then v_rejected:=true;
  end;
  if not v_rejected then raise exception 'Invalid booking status transition was accepted'; end if;

  if has_table_privilege('authenticated','public.rental_payments','update')
    or has_table_privilege('authenticated','public.rental_payments','delete') then
    raise exception 'Rental payment ledger is not append-only';
  end if;

  if not (select relrowsecurity from pg_class where oid='public.rental_assets'::regclass)
    or not (select relrowsecurity from pg_class where oid='public.rental_bookings'::regclass)
    or not (select relrowsecurity from pg_class where oid='public.rental_payments'::regclass)
    or not (select relrowsecurity from pg_class where oid='public.rental_maintenance'::regclass) then
    raise exception 'RLS is not enabled on all rental tables';
  end if;
  if has_table_privilege('anon','public.rental_assets','select')
    or has_table_privilege('anon','public.rental_bookings','select') then
    raise exception 'Anonymous access unexpectedly granted';
  end if;
end;
$test$;
rollback;