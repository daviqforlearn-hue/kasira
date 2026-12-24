-- Kasira v4: checkout terikat toko, validasi server-side, dan RPC login privat.
-- Terapkan setelah schema.sql, migration-v2.sql, dan migration-v3.sql.

-- Fungsi utama: toko harus dinyatakan eksplisit dan harus dimiliki/dianggotai user aktif.
create or replace function public.create_sale(
  p_items jsonb,
  p_paid numeric,
  p_method text default 'tunai',
  p_store_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_sale uuid;
  v_total numeric(14,2) := 0;
  v_item record;
  v_product public.products%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Sesi tidak valid' using errcode = '28000';
  end if;

  if p_store_id is null or not exists (
    select 1 from public.stores s
    where s.id = p_store_id
      and (
        s.owner_id = auth.uid()
        or exists (
          select 1 from public.store_members m
          where m.store_id = s.id
            and m.user_id = auth.uid()
            and m.active = true
        )
      )
  ) then
    raise exception 'Toko tidak ditemukan atau akses ditolak' using errcode = '42501';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) < 1 or jsonb_array_length(p_items) > 200 then
    raise exception 'Keranjang tidak valid';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_items) as x(value)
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

  -- Produk diproses berurutan dan dikunci untuk mencegah overselling/deadlock.
  for v_item in
    select (x.value->>'product_id')::uuid as product_id,
           sum((x.value->>'qty')::integer)::integer as qty
    from jsonb_array_elements(p_items) as x(value)
    group by (x.value->>'product_id')::uuid
    order by (x.value->>'product_id')::uuid
  loop
    if v_item.qty is null or v_item.qty <= 0 then
      raise exception 'Jumlah barang tidak valid';
    end if;

    select * into v_product
    from public.products
    where id = v_item.product_id and store_id = p_store_id
    for update;

    if not found then
      raise exception 'Produk tidak ditemukan di toko ini';
    end if;
    if v_product.stock < v_item.qty then
      raise exception 'Stok % tidak cukup', v_product.name;
    end if;

    v_total := v_total + (v_product.price * v_item.qty);
  end loop;

  if p_paid < v_total then
    raise exception 'Nominal pembayaran kurang';
  end if;

  insert into public.sales(store_id, cashier_id, total, paid, change_amount, method)
  values (p_store_id, auth.uid(), v_total, p_paid, p_paid - v_total, p_method)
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

    insert into public.sale_items(sale_id, product_id, name, qty, price, subtotal)
    values (v_sale, v_product.id, v_product.name, v_item.qty,
            v_product.price, v_product.price * v_item.qty);
  end loop;

  return v_sale;
end;
$$;

-- Kompatibilitas sementara untuk versi aplikasi lama: hanya diizinkan jika user
-- memiliki tepat satu toko aktif. Tidak ada lagi pemilihan toko secara acak.
create or replace function public.create_sale(
  p_items jsonb,
  p_paid numeric,
  p_method text default 'tunai'
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_store_ids uuid[];
begin
  if auth.uid() is null then
    raise exception 'Sesi tidak valid' using errcode = '28000';
  end if;

  select array_agg(s.id order by s.id)
  into v_store_ids
  from public.stores s
  where s.owner_id = auth.uid()
     or exists (
       select 1 from public.store_members m
       where m.store_id = s.id
         and m.user_id = auth.uid()
         and m.active = true
     );

  if coalesce(array_length(v_store_ids, 1), 0) <> 1 then
    raise exception 'Pilih toko secara eksplisit dengan aplikasi versi terbaru';
  end if;

  return public.create_sale(p_items, p_paid, p_method, v_store_ids[1]);
end;
$$;

revoke all on function public.create_sale(jsonb, numeric, text, uuid) from public, anon;
revoke all on function public.create_sale(jsonb, numeric, text) from public, anon;
grant execute on function public.create_sale(jsonb, numeric, text, uuid) to authenticated;
grant execute on function public.create_sale(jsonb, numeric, text) to authenticated;

-- RLS policies memakai helper SECURITY DEFINER ini; akses hanya untuk sesi login.
revoke all on function public.member_store_ids() from public, anon;
revoke all on function public.manager_store_ids() from public, anon;
grant execute on function public.member_store_ids() to authenticated;
grant execute on function public.manager_store_ids() to authenticated;

-- Hapus policy lama yang tumpang tindih; policy v2/v3 menjadi satu-satunya aturan.
drop policy if exists "pemilik toko" on public.stores;
drop policy if exists "produk milik toko" on public.products;
drop policy if exists "penjualan milik toko" on public.sales;
drop policy if exists "item milik toko" on public.sale_items;

-- Login attempt hanya dipanggil server dengan service_role.
revoke all on function public.login_blocked(text) from public, anon, authenticated;
revoke all on function public.login_failed(text) from public, anon, authenticated;
revoke all on function public.login_succeeded(text) from public, anon, authenticated;
grant execute on function public.login_blocked(text) to service_role;
grant execute on function public.login_failed(text) to service_role;
grant execute on function public.login_succeeded(text) to service_role;
