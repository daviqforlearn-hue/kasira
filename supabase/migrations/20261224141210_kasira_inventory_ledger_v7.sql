-- Kasira v7: ledger pergerakan stok dan penyesuaian stok atomik.
-- Stok awal, penjualan, pembatalan, dan penyesuaian dicatat sebagai histori immutable.

create table if not exists public.inventory_movements (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  product_name text not null,
  user_id uuid references auth.users(id) on delete set null,
  movement_type text not null check (movement_type in (
    'opening', 'purchase', 'sale', 'sale_cancel',
    'sale_return', 'purchase_return', 'adjustment',
    'transfer_in', 'transfer_out'
  )),
  quantity integer not null check (quantity <> 0),
  stock_before integer not null check (stock_before >= 0),
  stock_after integer not null check (stock_after >= 0),
  reference_id uuid,
  note text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists inventory_movements_store_created_idx
  on public.inventory_movements(store_id, created_at desc);
create index if not exists inventory_movements_product_created_idx
  on public.inventory_movements(product_id, created_at desc);

alter table public.inventory_movements enable row level security;
drop policy if exists "stok: anggota baca" on public.inventory_movements;
create policy "stok: anggota baca" on public.inventory_movements
  for select to authenticated
  using (store_id in (select public.member_store_ids()));

revoke all on table public.inventory_movements from anon, authenticated;
grant select on table public.inventory_movements to authenticated;

-- Catat stok awal secara otomatis saat produk dibuat.
create or replace function public.record_product_opening_stock()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.stock > 0 then
    insert into public.inventory_movements(
      store_id, product_id, product_name, user_id, movement_type,
      quantity, stock_before, stock_after, note
    )
    values (
      new.store_id, new.id, new.name, auth.uid(), 'opening',
      new.stock, 0, new.stock, 'Stok awal produk'
    );
  end if;
  return new;
end;
$$;

drop trigger if exists products_opening_stock_ledger on public.products;
create trigger products_opening_stock_ledger
  after insert on public.products
  for each row execute function public.record_product_opening_stock();

-- Penyesuaian stok manual hanya untuk pemilik/admin dan selalu membuat ledger.
create or replace function public.adjust_stock(
  p_store_id uuid,
  p_product_id uuid,
  p_delta integer,
  p_note text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_product public.products%rowtype;
  v_after integer;
  v_note text := btrim(coalesce(p_note, ''));
  v_movement uuid;
begin
  if auth.uid() is null then
    raise exception 'Sesi tidak valid' using errcode = '28000';
  end if;

  if p_delta is null or p_delta = 0 or p_delta < -1000000 or p_delta > 1000000 then
    raise exception 'Jumlah penyesuaian stok tidak valid';
  end if;
  if v_note = '' or length(v_note) > 250 then
    raise exception 'Alasan penyesuaian wajib diisi (maksimal 250 karakter)';
  end if;

  if not exists (
    select 1 from public.stores s
    where s.id = p_store_id and (
      s.owner_id = auth.uid()
      or exists (
        select 1 from public.store_members m
        where m.store_id = s.id and m.user_id = auth.uid()
          and m.active = true and m.role = 'admin'
      )
    )
  ) then
    raise exception 'Akses penyesuaian stok ditolak' using errcode = '42501';
  end if;

  select * into v_product
  from public.products
  where id = p_product_id and store_id = p_store_id
  for update;

  if not found then
    raise exception 'Produk tidak ditemukan di toko ini';
  end if;

  v_after := v_product.stock + p_delta;
  if v_after < 0 then
    raise exception 'Stok tidak boleh menjadi negatif';
  end if;

  update public.products set stock = v_after where id = v_product.id;

  insert into public.inventory_movements(
    store_id, product_id, product_name, user_id, movement_type,
    quantity, stock_before, stock_after, note
  )
  values (
    p_store_id, v_product.id, v_product.name, auth.uid(), 'adjustment',
    p_delta, v_product.stock, v_after, v_note
  )
  returning id into v_movement;

  return v_movement;
end;
$$;

revoke all on function public.adjust_stock(uuid, uuid, integer, text) from public, anon;
grant execute on function public.adjust_stock(uuid, uuid, integer, text) to authenticated;

-- Checkout tetap memakai harga database dan mengunci stok; setiap pengurangan dicatat.
create or replace function public.create_sale(
  p_items jsonb,
  p_paid numeric,
  p_method text default 'tunai',
  p_store_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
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
    if v_item.qty is null or v_item.qty <= 0 or v_product.stock < v_item.qty then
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
$$;

-- Pembatalan yang disetujui mengembalikan stok dan mencatat gerakan kebalikan.
create or replace function public.resolve_cancel(p_sale uuid, p_setuju boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_store uuid;
  v_status text;
  it record;
  v_product public.products%rowtype;
begin
  if auth.uid() is null or p_setuju is null then
    raise exception 'Permintaan tidak valid' using errcode = '28000';
  end if;

  select store_id, status into v_store, v_status
  from public.sales
  where id = p_sale
  for update;

  if not found or v_status <> 'menunggu_batal'
     or v_store not in (select public.manager_store_ids()) then
    raise exception 'Pengajuan tidak bisa diproses' using errcode = '42501';
  end if;

  if p_setuju then
    for it in
      select product_id, name, qty
      from public.sale_items
      where sale_id = p_sale and product_id is not null
      order by product_id
    loop
      select * into v_product
      from public.products
      where id = it.product_id
      for update;

      if found then
        update public.products
        set stock = stock + it.qty
        where id = v_product.id;

        insert into public.inventory_movements(
          store_id, product_id, product_name, user_id, movement_type,
          quantity, stock_before, stock_after, reference_id, note
        )
        values (
          v_store, v_product.id, v_product.name, auth.uid(), 'sale_cancel',
          it.qty, v_product.stock, v_product.stock + it.qty,
          p_sale, 'Stok dikembalikan dari pembatalan transaksi'
        );
      end if;
    end loop;

    update public.sales set status = 'dibatalkan' where id = p_sale;
  else
    update public.sales set status = 'selesai', alasan_batal = '' where id = p_sale;
  end if;
end;
$$;

revoke all on function public.resolve_cancel(uuid, boolean) from public, anon;
grant execute on function public.resolve_cancel(uuid, boolean) to authenticated;
