-- Align production/staging function bodies after the migration reconciliation.
-- Source of truth: validated Kasira Staging schema.
CREATE OR REPLACE FUNCTION private.guard_rental_asset_status()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if new.status in ('maintenance','inactive') and old.status is distinct from new.status
    and exists (
      select 1 from public.rental_bookings b
      where b.asset_id=new.id and b.store_id=new.store_id
        and b.status in ('pending','confirmed','ongoing')
        and b.ends_at > now()
    ) then
    raise exception 'Aset masih memiliki booking aktif atau mendatang. Selesaikan atau batalkan booking terlebih dahulu.'
      using errcode='23514';
  end if;
  new.updated_at := now();
  return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION private.guard_rental_refund()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_payment public.rental_payments%rowtype; v_refunded numeric;
begin
  select * into v_payment from public.rental_payments
  where id=new.payment_id and store_id=new.store_id for update;
  if not found or v_payment.status <> 'confirmed' then
    raise exception 'Pembayaran asal tidak ditemukan atau belum dikonfirmasi' using errcode='23514';
  end if;
  select coalesce(sum(r.amount),0) into v_refunded from public.rental_refunds r where r.payment_id=new.payment_id;
  if v_refunded + new.amount > v_payment.amount then
    raise exception 'Total pengembalian dana melebihi pembayaran asal' using errcode='23514';
  end if;
  new.recorded_by := (select auth.uid());
  return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION private.mark_store_trial_converted()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if old.trial_status='active' and old.trial_ends_at>now() and new.plan in ('toko','multi') and new.plan is distinct from old.plan then
  new.trial_status:='converted';
 end if;
 return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION private.prepare_rental_booking()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_asset public.rental_assets%rowtype;
  v_units numeric;
  v_transition_allowed boolean := false;
  v_paid numeric;
  v_refunded numeric;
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
$function$
;

CREATE OR REPLACE FUNCTION private.reject_expired_product_sale()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_expiry date;
begin
  if new.product_id is null then
    return new;
  end if;
  select p.expiry_date
    into v_expiry
  from public.products p
  join public.sales s on s.id = new.sale_id and s.store_id = p.store_id
  where p.id = new.product_id;
  if v_expiry is not null and v_expiry < current_date then
    raise exception 'Produk sudah melewati tanggal kedaluwarsa'
      using errcode = '23514';
  end if;
  return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION private.sync_offline_cash_sale_internal(p_idempotency_key uuid, p_branch_id uuid, p_shift_id uuid, p_items jsonb, p_paid numeric, p_customer_id uuid, p_snapshot jsonb, p_client_created_at timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 v_store uuid; v_existing public.offline_sales%rowtype; v_id uuid; v_sale uuid;
 v_product public.products%rowtype; v_snap jsonb; v_item record; v_reason text:='';
begin
 if auth.uid() is null or p_idempotency_key is null or p_branch_id is null or p_shift_id is null then
  raise exception 'Sesi atau identitas transaksi tidak valid' using errcode='28000';
 end if;
 if p_paid is null or p_paid<0 or p_items is null or jsonb_typeof(p_items)<>'array'
    or jsonb_array_length(p_items)<1 or jsonb_array_length(p_items)>200
    or p_snapshot is null or jsonb_typeof(p_snapshot)<>'object' then
  raise exception 'Snapshot transaksi offline tidak valid';
 end if;
 select store_id into v_store from public.store_branches where id=p_branch_id and active
 and private.user_can_access_branch(id,false);
 if v_store is null then raise exception 'Cabang tidak dapat diakses' using errcode='42501'; end if;
 if exists(select 1 from jsonb_array_elements(p_items) x(value)
   where coalesce(x.value->>'product_id','') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
   or coalesce(x.value->>'qty','') !~ '^[1-9][0-9]{0,5}$') then raise exception 'Item transaksi offline tidak valid'; end if;
 if not exists(select 1 from public.cashier_shifts sh where sh.id=p_shift_id and sh.store_id=v_store
   and sh.branch_id=p_branch_id and sh.cashier_id=auth.uid() and sh.status='open') then
  v_reason:='Shift kasir tidak lagi aktif pada cabang transaksi.';
 end if;
 insert into public.offline_sales(store_id,branch_id,shift_id,cashier_id,idempotency_key,client_created_at,payload,snapshot,paid,customer_id,status,conflict_reason)
 values(v_store,p_branch_id,p_shift_id,auth.uid(),p_idempotency_key,coalesce(p_client_created_at,now()),
   jsonb_build_object('items',p_items,'paid',p_paid,'customer_id',p_customer_id),p_snapshot,p_paid,p_customer_id,
   case when v_reason='' then 'syncing' else 'conflict' end,v_reason)
 on conflict(store_id,idempotency_key) do nothing
 returning id into v_id;
 if v_id is null then
  select * into v_existing from public.offline_sales where store_id=v_store and idempotency_key=p_idempotency_key for update;
  if v_existing.cashier_id<>auth.uid() or v_existing.branch_id<>p_branch_id then raise exception 'Kunci transaksi tidak cocok' using errcode='42501'; end if;
  if v_existing.status<>'queued' then
   return jsonb_build_object('id',v_existing.id,'status',v_existing.status,'sale_id',v_existing.sale_id,'reason',v_existing.conflict_reason);
  end if;
  update public.offline_sales set status='syncing',conflict_reason='',updated_at=now() where id=v_existing.id;
  v_id:=v_existing.id;
 end if;
 if v_reason<>'' then
  update public.offline_sales set status='conflict',conflict_reason=v_reason,updated_at=now() where id=v_id;
  return jsonb_build_object('id',v_id,'status','conflict','reason',v_reason);
 end if;

 if exists(select 1 from public.products p join jsonb_array_elements(coalesce(p_snapshot->'items','[]'::jsonb)) z(value) on z.value->>'product_id'=p.id::text where p.store_id=v_store and p.branch_id=p_branch_id and (p.cost<>coalesce((z.value->>'cost')::numeric,-1))) then v_reason:='Harga modal berubah sejak transaksi dibuat; perlu pemeriksaan admin.'; end if;
if v_reason='' and exists(select 1 from public.stores s where s.id=v_store and (coalesce((p_snapshot->>'tax_enabled')::boolean,false)<>s.tax_enabled or coalesce((p_snapshot->>'tax_rate')::numeric,0)<>case when s.tax_enabled then s.tax_rate else 0 end or coalesce((p_snapshot->>'rounding_increment')::integer,1)<>s.rounding_increment or coalesce(p_snapshot->>'rounding_mode','nearest')<>s.rounding_mode)) then v_reason:='Pengaturan pajak atau pembulatan berubah sejak transaksi dibuat.'; end if;
if v_reason='' and p_customer_id is not null and not exists(select 1 from public.customers c where c.id=p_customer_id and c.store_id=v_store and c.active and c.discount_percent=coalesce((p_snapshot->>'discount_percent')::numeric,0)) then v_reason:='Diskon pelanggan berubah sejak transaksi dibuat.'; end if;
perform set_config('app.branch_id',p_branch_id::text,true);
 for v_item in select (x.value->>'product_id')::uuid product_id,sum((x.value->>'qty')::integer)::integer qty
   from jsonb_array_elements(p_items) x(value) group by (x.value->>'product_id')::uuid order by (x.value->>'product_id')::uuid
 loop
  select * into v_product from public.products where id=v_item.product_id and store_id=v_store and branch_id=p_branch_id for update;
  if not found then v_reason:='Produk tidak tersedia pada cabang transaksi.'; exit; end if;
  select z.value into v_snap from jsonb_array_elements(coalesce(p_snapshot->'items','[]'::jsonb)) z(value)
    where z.value->>'product_id'=v_item.product_id::text limit 1;
  if v_snap is null or v_product.active is false or v_product.name<>coalesce(v_snap->>'name','')
    or v_product.sku<>coalesce(v_snap->>'sku','') or v_product.price<>coalesce((v_snap->>'price')::numeric,-1) then
   v_reason:='Data produk atau harga berubah sejak transaksi dibuat; perlu pemeriksaan admin.'; exit;
  end if;
  if v_product.stock<v_item.qty then v_reason:='Stok cabang tidak mencukupi saat sinkronisasi; perlu keputusan admin.'; exit; end if;
 end loop;
 if v_reason<>'' then
  update public.offline_sales set status='conflict',conflict_reason=v_reason,updated_at=now() where id=v_id;
  insert into public.activity_logs(store_id,branch_id,user_id,action,detail)
  values(v_store,p_branch_id,auth.uid(),'offline_sale_conflict',jsonb_build_object('offline_sale_id',v_id,'reason',v_reason));
  return jsonb_build_object('id',v_id,'status','conflict','reason',v_reason);
 end if;

 begin
  v_sale:=public.create_sale(p_items,p_paid,'tunai',v_store,p_idempotency_key,p_customer_id);
  if (select total from public.sales where id=v_sale) <> coalesce((p_snapshot->>'total')::numeric,-1) then raise exception 'Total transaksi berubah sejak transaksi offline dibuat; perlu pemeriksaan admin.'; end if;
  update public.offline_sales set status='synced',sale_id=v_sale,conflict_reason='',synced_at=now(),updated_at=now() where id=v_id;
  insert into public.activity_logs(store_id,branch_id,user_id,action,detail)
  values(v_store,p_branch_id,auth.uid(),'offline_sale_synced',jsonb_build_object('offline_sale_id',v_id,'sale_id',v_sale));
  return jsonb_build_object('id',v_id,'status','synced','sale_id',v_sale);
 exception when others then
  get stacked diagnostics v_reason=message_text;
  update public.offline_sales set status=case when v_reason ilike '%stok%' or v_reason ilike '%shift%' or v_reason ilike '%berubah%' then 'conflict' else 'failed' end,
    conflict_reason=left(v_reason,500),updated_at=now() where id=v_id;
  insert into public.activity_logs(store_id,branch_id,user_id,action,detail)
  values(v_store,p_branch_id,auth.uid(),'offline_sale_sync_failed',jsonb_build_object('offline_sale_id',v_id,'reason',left(v_reason,500)));
  return jsonb_build_object('id',v_id,'status',case when v_reason ilike '%stok%' or v_reason ilike '%shift%' or v_reason ilike '%berubah%' then 'conflict' else 'failed' end,'reason',left(v_reason,500));
 end;
end; $function$
;

CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_payment_methods text[]:=array['tunai']::text[];
begin
 if coalesce(new.raw_user_meta_data->>'staff','')='true' then return new; end if;
 if coalesce(new.raw_user_meta_data->>'account_type','')='pelanggan' then return new; end if;
 if coalesce(new.raw_user_meta_data->>'account_type','')<>'pemilik' then raise exception 'Jenis akun tidak valid'; end if;
 if jsonb_typeof(new.raw_user_meta_data->'payment_methods')='array' then
  select array_agg(allowed.method order by allowed.position) into v_payment_methods
  from unnest(array['tunai','kartu','transfer','qris']::text[]) with ordinality as allowed(method,position)
  where allowed.method in (select jsonb_array_elements_text(new.raw_user_meta_data->'payment_methods'));
 end if;
 if coalesce(cardinality(v_payment_methods),0)=0 then v_payment_methods:=array['tunai']::text[]; end if;
 insert into public.stores(owner_id,name,address,payment_methods,plan,trial_started_at,trial_ends_at,trial_status)
 values(new.id,left(coalesce(nullif(trim(new.raw_user_meta_data->>'nama_toko'),''),'Toko Saya'),100),
 left(coalesce(trim(new.raw_user_meta_data->>'alamat_toko'),''),250),v_payment_methods,'multi',now(),now()+interval '14 days','active');
 return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.login_lockout_check(p_email text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_email text := lower(btrim(coalesce(p_email,'')));
  v_locked_until timestamptz;
begin
  if v_email = '' or length(v_email) > 320 then
    raise exception 'Email tidak valid';
  end if;

  select locked_until into v_locked_until
  from private.login_attempts
  where email = v_email
  for update;

  if not found then return false; end if;
  if v_locked_until is not null and v_locked_until > now() then
    return true;
  end if;
  if v_locked_until is not null and v_locked_until <= now() then
    update private.login_attempts
    set failed_count = 0, locked_until = null, updated_at = now()
    where email = v_email;
  end if;
  return false;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.login_record_failure(p_email text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_email text := lower(btrim(coalesce(p_email,'')));
  v_count integer;
  v_locked_until timestamptz;
begin
  if v_email = '' or length(v_email) > 320 then
    raise exception 'Email tidak valid';
  end if;

  insert into private.login_attempts(email,failed_count,locked_until,updated_at)
  values(v_email,1,null,now())
  on conflict(email) do update
  set failed_count = case
        when private.login_attempts.locked_until is not null
         and private.login_attempts.locked_until <= now() then 1
        when private.login_attempts.locked_until is not null
         and private.login_attempts.locked_until > now() then private.login_attempts.failed_count
        else private.login_attempts.failed_count + 1
      end,
      locked_until = case
        when private.login_attempts.locked_until is not null
         and private.login_attempts.locked_until > now() then private.login_attempts.locked_until
        when private.login_attempts.locked_until is not null
         and private.login_attempts.locked_until <= now() then null
        when private.login_attempts.failed_count + 1 >= 5 then now() + interval '15 minutes'
        else null
      end,
      updated_at=now()
  returning failed_count,locked_until into v_count,v_locked_until;

  return v_locked_until is not null and v_locked_until > now();
end;
$function$
;

CREATE OR REPLACE FUNCTION public.login_record_success(p_email text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_email text := lower(btrim(coalesce(p_email,'')));
begin
  if v_email = '' or length(v_email) > 320 then
    raise exception 'Email tidak valid';
  end if;
  delete from private.login_attempts where email=v_email;
end;
$function$
;

alter table public.products
  drop constraint if exists products_warranty_months_check;

alter table public.products
  add constraint products_warranty_months_check
  check (warranty_months >= 0 and warranty_months <= 120);
