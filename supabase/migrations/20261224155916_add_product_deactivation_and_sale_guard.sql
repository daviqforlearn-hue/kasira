
alter table public.products
  add column active boolean not null default true;

grant select (active) on public.products to authenticated;
grant insert (active) on public.products to authenticated;
grant update (active) on public.products to authenticated;

CREATE OR REPLACE FUNCTION public.create_sale(p_items jsonb, p_paid numeric, p_method text DEFAULT 'tunai'::text, p_store_id uuid DEFAULT NULL::uuid, p_idempotency_key uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_sale uuid;
  v_shift uuid;
  v_total numeric(14,2) := 0;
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

  -- Return the existing sale when the same request is retried after a timeout.
  select id into v_sale
  from public.sales
  where cashier_id = auth.uid()
    and idempotency_key = p_idempotency_key;
  if found then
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

  -- Recheck after locking the shift to serialize duplicate clicks.
  select id into v_sale
  from public.sales
  where cashier_id = auth.uid()
    and idempotency_key = p_idempotency_key;
  if found then
    return v_sale;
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

    if not found then
      raise exception 'Produk tidak ditemukan di toko ini';
    end if;
    if not v_product.active then
      raise exception 'Produk % sedang nonaktif',v_product.name;
    end if;
    if v_item.qty is null or v_item.qty <= 0 or v_product.stock < v_item.qty then
      raise exception 'Stok % tidak cukup', v_product.name;
    end if;
    v_total := v_total + (v_product.price * v_item.qty);
  end loop;

  if p_paid < v_total then
    raise exception 'Nominal pembayaran kurang';
  end if;
  if p_method <> 'tunai' and p_paid <> v_total then
    raise exception 'Pembayaran non-tunai harus sama dengan total transaksi';
  end if;

  insert into public.sales(store_id, cashier_id, shift_id, idempotency_key, total, paid, change_amount, method)
  values (p_store_id, auth.uid(), v_shift, p_idempotency_key, v_total, p_paid, p_paid - v_total, p_method)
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

    update public.products
    set stock = stock - v_item.qty
    where id = v_product.id;

    insert into public.inventory_movements(
      store_id, product_id, product_name, user_id, movement_type,
      quantity, stock_before, stock_after, reference_id, note
    )
    values (
      p_store_id, v_product.id, v_product.name, auth.uid(), 'sale',
      -v_item.qty, v_product.stock, v_product.stock - v_item.qty,
      v_sale, 'Penjualan'
    );

    insert into public.sale_items(sale_id, product_id, name, qty, price, subtotal)
    values (v_sale, v_product.id, v_product.name, v_item.qty,
            v_product.price, v_product.price * v_item.qty);
  end loop;

  return v_sale;
end;
$function$
;
CREATE OR REPLACE FUNCTION public.create_pending_sale(p_items jsonb, p_store_id uuid, p_idempotency_key uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_sale uuid;
  v_shift uuid;
  v_total numeric(14,2) := 0;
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
  if found then return v_sale; end if;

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
    if not v_product.active then
      raise exception 'Produk % sedang nonaktif',v_product.name;
    end if;
    if v_item.qty <= 0 or v_product.stock < v_item.qty then
      raise exception 'Stok % tidak cukup',v_product.name;
    end if;
    v_total := v_total + (v_product.price * v_item.qty);
  end loop;

  insert into public.sales(
    store_id,cashier_id,shift_id,idempotency_key,
    total,paid,change_amount,method,status,paid_at,expires_at
  )
  values(
    p_store_id,auth.uid(),v_shift,p_idempotency_key,
    v_total,0,0,'tunai','menunggu_pembayaran',null,now()+interval '15 minutes'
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

    update public.products
    set stock = stock - v_item.qty
    where id = v_product.id;

    insert into public.inventory_movements(
      store_id,product_id,product_name,user_id,movement_type,
      quantity,stock_before,stock_after,reference_id,note
    )
    values(
      p_store_id,v_product.id,v_product.name,auth.uid(),'reservation',
      -v_item.qty,v_product.stock,v_product.stock-v_item.qty,
      v_sale,'Stok dipesan untuk transaksi menunggu pembayaran'
    );

    insert into public.sale_items(sale_id,product_id,name,qty,price,subtotal)
    values(v_sale,v_product.id,v_product.name,v_item.qty,v_product.price,v_product.price*v_item.qty);
  end loop;

  return v_sale;
end;
$function$
;
