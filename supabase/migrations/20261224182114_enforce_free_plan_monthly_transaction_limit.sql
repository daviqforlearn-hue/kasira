CREATE OR REPLACE FUNCTION public.create_pending_sale(p_items jsonb, p_store_id uuid, p_idempotency_key uuid, p_customer_id uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_sale uuid;
  v_plan text;
  v_month_start timestamptz;
  v_monthly_transactions integer := 0;
  v_plan text;
  v_month_start timestamptz;
  v_monthly_transactions integer := 0;
  v_shift uuid;
  v_total numeric(14,2) := 0;
  v_subtotal numeric(14,2) := 0;
  v_discount numeric(14,2) := 0;
  v_discount_percent numeric(5,2) := 0;
  v_tax_enabled boolean := false;
  v_store_tax_rate numeric(5,2) := 0;
  v_tax_rate numeric(5,2) := 0;
  v_tax_amount numeric(14,2) := 0;
  v_rounding_increment integer := 1;
  v_rounding_mode text := 'nearest';
  v_pre_round numeric(14,2) := 0;
  v_rounded_total numeric(14,2) := 0;
  v_rounding_adjustment numeric(14,2) := 0;
  v_line_subtotal numeric(14,2) := 0;
  v_line_discount numeric(14,2) := 0;
  v_customer_name text := '';
  v_customer public.customers%rowtype;
  v_item record;
  v_product public.products%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Sesi tidak valid' using errcode = '28000';
  end if;
  if p_idempotency_key is null then
    raise exception 'Kunci transaksi tidak valid';
  end if;
  if p_store_id is null or p_store_id not in (select private.member_store_ids()) then
    raise exception 'Toko tidak ditemukan atau akses ditolak' using errcode = '42501';
  end if;

  select id into v_sale
  from public.sales
  where cashier_id = auth.uid()
    and idempotency_key = p_idempotency_key;
  if found then
    if not exists (select 1 from public.sales where id=v_sale and store_id=p_store_id) then
      raise exception 'Kunci transaksi sudah digunakan di toko lain';
    end if;
    return v_sale;
  end if;
  -- Serialize checkout per store to enforce the monthly cap under concurrent requests.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_store_id::text, 0));
  -- Recheck idempotency after waiting for the per-store lock.
  select id into v_sale
  from public.sales
  where cashier_id = auth.uid()
    and idempotency_key = p_idempotency_key;
  if found then
    if not exists (select 1 from public.sales where id = v_sale and store_id = p_store_id) then
      raise exception 'Kunci transaksi sudah digunakan di toko lain';
    end if;
    return v_sale;
  end if;
  select plan into v_plan from public.stores where id = p_store_id;
  if v_plan = 'gratis' then
    v_month_start := date_trunc('month', now() at time zone 'Asia/Jakarta') at time zone 'Asia/Jakarta';
    select count(*)::integer into v_monthly_transactions
    from public.sales
    where store_id = p_store_id
      and created_at >= v_month_start
      and created_at < v_month_start + interval '1 month'
      and status <> 'dibatalkan';
    if v_monthly_transactions >= 300 then
      raise exception 'Paket Gratis mencapai batas 300 transaksi pada bulan ini. Hubungi Kasira untuk informasi paket Toko.'
        using errcode = '54000';
    end if;
  end if;

  -- Serialize checkout per store to enforce the monthly cap under concurrent requests.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_store_id::text, 0));
  -- Recheck idempotency after waiting for the per-store lock.
  select id into v_sale
  from public.sales
  where cashier_id = auth.uid()
    and idempotency_key = p_idempotency_key;
  if found then
    if not exists (select 1 from public.sales where id = v_sale and store_id = p_store_id) then
      raise exception 'Kunci transaksi sudah digunakan di toko lain';
    end if;
    return v_sale;
  end if;
  select plan into v_plan from public.stores where id = p_store_id;
  if v_plan = 'gratis' then
    v_month_start := date_trunc('month', now() at time zone 'Asia/Jakarta') at time zone 'Asia/Jakarta';
    select count(*)::integer into v_monthly_transactions
    from public.sales
    where store_id = p_store_id
      and created_at >= v_month_start
      and created_at < v_month_start + interval '1 month'
      and status <> 'dibatalkan';
    if v_monthly_transactions >= 300 then
      raise exception 'Paket Gratis mencapai batas 300 transaksi pada bulan ini. Hubungi Kasira untuk informasi paket Toko.'
        using errcode = '54000';
    end if;
  end if;

  select tax_enabled, tax_rate, rounding_increment, rounding_mode
  into v_tax_enabled, v_store_tax_rate, v_rounding_increment, v_rounding_mode
  from public.stores where id = p_store_id;

  if p_customer_id is not null then
    select * into v_customer from public.customers
    where id = p_customer_id and store_id = p_store_id and active = true;
    if not found then raise exception 'Pelanggan tidak ditemukan atau nonaktif'; end if;
    v_discount_percent := v_customer.discount_percent;
    v_customer_name := v_customer.name;
  end if;

  select id into v_shift
  from public.cashier_shifts
  where store_id = p_store_id
    and cashier_id = auth.uid()
    and status = 'open'
  for update;
  if not found then raise exception 'Buka shift kasir terlebih dahulu'; end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) < 1 or jsonb_array_length(p_items) > 200 then
    raise exception 'Keranjang tidak valid';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_items) as x(value)
    where jsonb_typeof(x.value) <> 'object'
       or coalesce(x.value->>'product_id','') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
       or coalesce(x.value->>'qty','') !~ '^[1-9][0-9]{0,5}$'
  ) then
    raise exception 'Data barang atau jumlah tidak valid';
  end if;

  for v_item in
    select (x.value->>'product_id')::uuid as product_id,
           sum((x.value->>'qty')::integer)::integer as qty
    from jsonb_array_elements(p_items) as x(value)
    group by (x.value->>'product_id')::uuid
    order by (x.value->>'product_id')::uuid
  loop
    select * into v_product
    from public.products
    where id = v_item.product_id and store_id = p_store_id
    for update;
    if not found then raise exception 'Produk tidak ditemukan di toko ini'; end if;
    if not v_product.active then raise exception 'Produk % sedang nonaktif',v_product.name; end if;
    if v_item.qty <= 0 or v_product.stock < v_item.qty then
      raise exception 'Stok % tidak cukup',v_product.name;
    end if;
    v_subtotal := v_subtotal + (v_product.price * v_item.qty);
    v_line_subtotal := round(v_product.price * v_item.qty, 2);
    v_discount := v_discount + round(v_line_subtotal * v_discount_percent / 100, 2);
  end loop;

  v_discount := round(v_discount, 2);
  v_tax_rate := case when v_tax_enabled then v_store_tax_rate else 0 end;
  v_tax_amount := round((v_subtotal - v_discount) * v_tax_rate / 100, 2);
  v_pre_round := (v_subtotal - v_discount) + v_tax_amount;
  v_rounded_total := case v_rounding_mode
    when 'up' then ceil(v_pre_round / v_rounding_increment) * v_rounding_increment
    when 'down' then floor(v_pre_round / v_rounding_increment) * v_rounding_increment
    else round(v_pre_round / v_rounding_increment) * v_rounding_increment
  end;
  v_total := round(v_rounded_total, 2);
  v_rounding_adjustment := round(v_total - v_pre_round, 2);

  insert into public.sales(
    store_id,cashier_id,shift_id,idempotency_key,subtotal,discount_amount,
    tax_rate,tax_amount,rounding_adjustment,customer_id,customer_name,
    member_discount_percent,total,paid,change_amount,method,status,paid_at,expires_at
  )
  values(
    p_store_id,auth.uid(),v_shift,p_idempotency_key,v_subtotal,v_discount,
    v_tax_rate,v_tax_amount,v_rounding_adjustment,p_customer_id,v_customer_name,
    v_discount_percent,v_total,0,0,'tunai','menunggu_pembayaran',null,now()+interval '15 minutes'
  )
  returning id into v_sale;

  for v_item in
    select (x.value->>'product_id')::uuid as product_id,
           sum((x.value->>'qty')::integer)::integer as qty
    from jsonb_array_elements(p_items) as x(value)
    group by (x.value->>'product_id')::uuid
    order by (x.value->>'product_id')::uuid
  loop
    select * into v_product
    from public.products
    where id = v_item.product_id and store_id = p_store_id
    for update;

    update public.products set stock = stock - v_item.qty where id = v_product.id;

    insert into public.inventory_movements(
      store_id,product_id,product_name,user_id,movement_type,
      quantity,stock_before,stock_after,reference_id,note
    )
    values(
      p_store_id,v_product.id,v_product.name,auth.uid(),'reservation',
      -v_item.qty,v_product.stock,v_product.stock-v_item.qty,
      v_sale,'Stok dipesan untuk transaksi menunggu pembayaran'
    );

    v_line_subtotal := round(v_product.price * v_item.qty, 2);
    v_line_discount := round(v_line_subtotal * v_discount_percent / 100, 2);
    insert into public.sale_items(sale_id,product_id,name,qty,price,subtotal,discount_amount,line_total)
    values(v_sale,v_product.id,v_product.name,v_item.qty,v_product.price,
           v_line_subtotal,v_line_discount,v_line_subtotal-v_line_discount);
  end loop;

  return v_sale;
end;
$function$;

CREATE OR REPLACE FUNCTION public.create_sale(p_items jsonb, p_paid numeric, p_method text DEFAULT 'tunai'::text, p_store_id uuid DEFAULT NULL::uuid, p_idempotency_key uuid DEFAULT NULL::uuid, p_customer_id uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_sale uuid;
  v_plan text;
  v_month_start timestamptz;
  v_monthly_transactions integer := 0;
  v_plan text;
  v_month_start timestamptz;
  v_monthly_transactions integer := 0;
  v_shift uuid;
  v_total numeric(14,2) := 0;
  v_subtotal numeric(14,2) := 0;
  v_discount numeric(14,2) := 0;
  v_discount_percent numeric(5,2) := 0;
  v_tax_enabled boolean := false;
  v_store_tax_rate numeric(5,2) := 0;
  v_tax_rate numeric(5,2) := 0;
  v_tax_amount numeric(14,2) := 0;
  v_rounding_increment integer := 1;
  v_rounding_mode text := 'nearest';
  v_pre_round numeric(14,2) := 0;
  v_rounded_total numeric(14,2) := 0;
  v_rounding_adjustment numeric(14,2) := 0;
  v_line_subtotal numeric(14,2) := 0;
  v_line_discount numeric(14,2) := 0;
  v_customer_name text := '';
  v_customer public.customers%rowtype;
  v_item record;
  v_product public.products%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Sesi tidak valid' using errcode = '28000';
  end if;
  if p_idempotency_key is null then
    raise exception 'Kunci transaksi tidak valid';
  end if;

  if p_store_id is null or not exists (
    select 1 from public.stores s
    where s.id = p_store_id
      and (
        s.owner_id = auth.uid()
        or exists (
          select 1 from public.store_members m
          where m.store_id = s.id and m.user_id = auth.uid() and m.active = true
        )
      )
  ) then
    raise exception 'Toko tidak ditemukan atau akses ditolak' using errcode = '42501';
  end if;

  select id into v_sale
  from public.sales
  where cashier_id = auth.uid()
    and idempotency_key = p_idempotency_key;
  if found then
    if not exists (select 1 from public.sales where id=v_sale and store_id=p_store_id) then
      raise exception 'Kunci transaksi sudah digunakan di toko lain';
    end if;
    return v_sale;
  end if;

  select id into v_shift
  from public.cashier_shifts
  where store_id = p_store_id
    and cashier_id = auth.uid()
    and status = 'open'
  for update;
  if not found then
    raise exception 'Buka shift kasir terlebih dahulu';
  end if;

  select id into v_sale
  from public.sales
  where cashier_id = auth.uid()
    and idempotency_key = p_idempotency_key;
  if found then
    if not exists (select 1 from public.sales where id=v_sale and store_id=p_store_id) then
      raise exception 'Kunci transaksi sudah digunakan di toko lain';
    end if;
    return v_sale;
  end if;

  -- Serialize checkout per store to enforce the monthly cap under concurrent requests.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_store_id::text, 0));
  -- Recheck idempotency after waiting for the per-store lock.
  select id into v_sale
  from public.sales
  where cashier_id = auth.uid()
    and idempotency_key = p_idempotency_key;
  if found then
    if not exists (select 1 from public.sales where id = v_sale and store_id = p_store_id) then
      raise exception 'Kunci transaksi sudah digunakan di toko lain';
    end if;
    return v_sale;
  end if;
  select plan into v_plan from public.stores where id = p_store_id;
  if v_plan = 'gratis' then
    v_month_start := date_trunc('month', now() at time zone 'Asia/Jakarta') at time zone 'Asia/Jakarta';
    select count(*)::integer into v_monthly_transactions
    from public.sales
    where store_id = p_store_id
      and created_at >= v_month_start
      and created_at < v_month_start + interval '1 month'
      and status <> 'dibatalkan';
    if v_monthly_transactions >= 300 then
      raise exception 'Paket Gratis mencapai batas 300 transaksi pada bulan ini. Hubungi Kasira untuk informasi paket Toko.'
        using errcode = '54000';
    end if;
  end if;

  -- Serialize checkout per store to enforce the monthly cap under concurrent requests.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_store_id::text, 0));
  -- Recheck idempotency after waiting for the per-store lock.
  select id into v_sale
  from public.sales
  where cashier_id = auth.uid()
    and idempotency_key = p_idempotency_key;
  if found then
    if not exists (select 1 from public.sales where id = v_sale and store_id = p_store_id) then
      raise exception 'Kunci transaksi sudah digunakan di toko lain';
    end if;
    return v_sale;
  end if;
  select plan into v_plan from public.stores where id = p_store_id;
  if v_plan = 'gratis' then
    v_month_start := date_trunc('month', now() at time zone 'Asia/Jakarta') at time zone 'Asia/Jakarta';
    select count(*)::integer into v_monthly_transactions
    from public.sales
    where store_id = p_store_id
      and created_at >= v_month_start
      and created_at < v_month_start + interval '1 month'
      and status <> 'dibatalkan';
    if v_monthly_transactions >= 300 then
      raise exception 'Paket Gratis mencapai batas 300 transaksi pada bulan ini. Hubungi Kasira untuk informasi paket Toko.'
        using errcode = '54000';
    end if;
  end if;

  select tax_enabled, tax_rate, rounding_increment, rounding_mode
  into v_tax_enabled, v_store_tax_rate, v_rounding_increment, v_rounding_mode
  from public.stores where id = p_store_id;

  if p_customer_id is not null then
    select * into v_customer
    from public.customers
    where id = p_customer_id and store_id = p_store_id and active = true;
    if not found then raise exception 'Pelanggan tidak ditemukan atau nonaktif'; end if;
    v_discount_percent := v_customer.discount_percent;
    v_customer_name := v_customer.name;
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) < 1 or jsonb_array_length(p_items) > 200 then
    raise exception 'Keranjang tidak valid';
  end if;

  if exists (
    select 1 from jsonb_array_elements(p_items) as x(value)
    where jsonb_typeof(x.value) <> 'object'
       or coalesce(x.value->>'product_id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
       or coalesce(x.value->>'qty', '') !~ '^[1-9][0-9]{0,5}$'
  ) then
    raise exception 'Data barang atau jumlah tidak valid';
  end if;

  if p_paid is null or p_paid < 0
     or p_paid::text in ('NaN', 'Infinity', '-Infinity') then
    raise exception 'Nominal pembayaran tidak valid';
  end if;
  if p_method is null or p_method not in ('tunai', 'transfer', 'qris', 'kartu') then
    raise exception 'Metode pembayaran tidak valid';
  end if;

  for v_item in
    select (x.value->>'product_id')::uuid as product_id,
           sum((x.value->>'qty')::integer)::integer as qty
    from jsonb_array_elements(p_items) as x(value)
    group by (x.value->>'product_id')::uuid
    order by (x.value->>'product_id')::uuid
  loop
    select * into v_product
    from public.products
    where id = v_item.product_id and store_id = p_store_id
    for update;

    if not found then raise exception 'Produk tidak ditemukan di toko ini'; end if;
    if not v_product.active then raise exception 'Produk % sedang nonaktif',v_product.name; end if;
    if v_item.qty is null or v_item.qty <= 0 or v_product.stock < v_item.qty then
      raise exception 'Stok % tidak cukup', v_product.name;
    end if;
    v_subtotal := v_subtotal + (v_product.price * v_item.qty);
    v_line_subtotal := round(v_product.price * v_item.qty, 2);
    v_discount := v_discount + round(v_line_subtotal * v_discount_percent / 100, 2);
  end loop;

  v_discount := round(v_discount, 2);
  v_tax_rate := case when v_tax_enabled then v_store_tax_rate else 0 end;
  v_tax_amount := round((v_subtotal - v_discount) * v_tax_rate / 100, 2);
  v_pre_round := (v_subtotal - v_discount) + v_tax_amount;
  v_rounded_total := case v_rounding_mode
    when 'up' then ceil(v_pre_round / v_rounding_increment) * v_rounding_increment
    when 'down' then floor(v_pre_round / v_rounding_increment) * v_rounding_increment
    else round(v_pre_round / v_rounding_increment) * v_rounding_increment
  end;
  v_total := round(v_rounded_total, 2);
  v_rounding_adjustment := round(v_total - v_pre_round, 2);

  if p_paid < v_total then raise exception 'Nominal pembayaran kurang'; end if;
  if p_method <> 'tunai' and p_paid <> v_total then
    raise exception 'Pembayaran non-tunai harus sama dengan total transaksi';
  end if;

  insert into public.sales(
    store_id, cashier_id, shift_id, idempotency_key, subtotal, discount_amount,
    tax_rate, tax_amount, rounding_adjustment, customer_id, customer_name,
    member_discount_percent, total, paid, change_amount, method
  )
  values (
    p_store_id, auth.uid(), v_shift, p_idempotency_key, v_subtotal, v_discount,
    v_tax_rate, v_tax_amount, v_rounding_adjustment, p_customer_id, v_customer_name,
    v_discount_percent, v_total, p_paid, p_paid - v_total, p_method
  )
  returning id into v_sale;

  for v_item in
    select (x.value->>'product_id')::uuid as product_id,
           sum((x.value->>'qty')::integer)::integer as qty
    from jsonb_array_elements(p_items) as x(value)
    group by (x.value->>'product_id')::uuid
    order by (x.value->>'product_id')::uuid
  loop
    select * into v_product
    from public.products
    where id = v_item.product_id and store_id = p_store_id;

    update public.products set stock = stock - v_item.qty where id = v_product.id;

    insert into public.inventory_movements(
      store_id, product_id, product_name, user_id, movement_type,
      quantity, stock_before, stock_after, reference_id, note
    )
    values (
      p_store_id, v_product.id, v_product.name, auth.uid(), 'sale',
      -v_item.qty, v_product.stock, v_product.stock - v_item.qty,
      v_sale, 'Penjualan'
    );

    v_line_subtotal := round(v_product.price * v_item.qty, 2);
    v_line_discount := round(v_line_subtotal * v_discount_percent / 100, 2);
    insert into public.sale_items(sale_id, product_id, name, qty, price, subtotal, discount_amount, line_total)
    values (v_sale, v_product.id, v_product.name, v_item.qty,
            v_product.price, v_line_subtotal, v_line_discount, v_line_subtotal - v_line_discount);
  end loop;

  return v_sale;
end;
$function$;
