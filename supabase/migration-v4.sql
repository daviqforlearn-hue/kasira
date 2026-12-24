-- Kasira v4: transaksi eksplisit per toko, validasi server-side, dan pembatasan RPC login
-- Aman dijalankan setelah schema.sql, migration-v2.sql, dan migration-v3.sql.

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
    select 1
    from public.stores s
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

  if p_items is null or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) < 1 or jsonb_array_length(p_items) > 200 then
    raise exception 'Keranjang tidak valid';
  end if;
  if p_paid is null or p_paid < 0 then
    raise exception 'Nominal pembayaran tidak valid';
  end if;
  if p_method not in ('tunai', 'transfer', 'qris') then
    raise exception 'Metode pembayaran tidak valid';
  end if;

  -- Agregasi produk mencegah item duplikat melewati validasi stok.
  for v_item in
    select (x.value->>'product_id')::uuid as product_id,
           sum((x.value->>'qty')::integer)::integer as qty
    from jsonb_array_elements(p_items) x(value)
    group by (x.value->>'product_id')::uuid
    order by (x.value->>'product_id')::uuid
  loop
    if v_item.product_id is null or v_item.qty is null or v_item.qty <= 0 then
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
    from jsonb_array_elements(p_items) x(value)
    group by (x.value->>'product_id')::uuid
    order by (x.value->>'product_id')::uuid
  loop
    select * into v_product from public.products
    where id = v_item.product_id and store_id = p_store_id;

    update public.products set stock = stock - v_item.qty
    where id = v_product.id;

    insert into public.sale_items(sale_id, product_id, name, qty, price, subtotal)
    values (v_sale, v_product.id, v_product.name, v_item.qty,
            v_product.price, v_product.price * v_item.qty);
  end loop;

  return v_sale;
end;
$$;

revoke all on function public.create_sale(jsonb, numeric, text, uuid) from public, anon;
grant execute on function public.create_sale(jsonb, numeric, text, uuid) to authenticated;

-- Login attempt RPC hanya dipanggil dari Server Action memakai service-role key.
revoke all on function public.login_blocked(text) from public, anon, authenticated;
revoke all on function public.login_failed(text) from public, anon, authenticated;
revoke all on function public.login_succeeded(text) from public, anon, authenticated;
grant execute on function public.login_blocked(text) to service_role;
grant execute on function public.login_failed(text) to service_role;
grant execute on function public.login_succeeded(text) to service_role;
