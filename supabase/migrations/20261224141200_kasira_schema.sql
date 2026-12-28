-- Kasira · skema database
-- dibuat oleh Muhammad Daviq
-- Jalankan seluruh file ini di Supabase: SQL Editor > New query > Run

create table if not exists public.stores (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null unique references auth.users(id) on delete cascade,
  name text not null,
  address text not null default '',
  plan text not null default 'gratis' check (plan in ('gratis', 'toko', 'multi')),
  created_at timestamptz not null default now()
);

create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  sku text not null default '',
  name text not null,
  price numeric(12,2) not null check (price >= 0),
  cost numeric(12,2) not null default 0,
  stock integer not null default 0 check (stock >= 0),
  created_at timestamptz not null default now(),
  unique (store_id, sku)
);
create index if not exists products_store_idx on public.products(store_id);

create table if not exists public.sales (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  cashier_id uuid references auth.users(id) on delete set null,
  total numeric(12,2) not null,
  paid numeric(12,2) not null,
  change_amount numeric(12,2) not null,
  method text not null default 'tunai',
  created_at timestamptz not null default now()
);
create index if not exists sales_store_created_idx on public.sales(store_id, created_at);

create table if not exists public.sale_items (
  id uuid primary key default gen_random_uuid(),
  sale_id uuid not null references public.sales(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  name text not null,
  qty integer not null check (qty > 0),
  price numeric(12,2) not null,
  subtotal numeric(12,2) not null
);
create index if not exists sale_items_sale_idx on public.sale_items(sale_id);

-- ============ Row Level Security ============
alter table public.stores enable row level security;
alter table public.products enable row level security;
alter table public.sales enable row level security;
alter table public.sale_items enable row level security;

drop policy if exists "pemilik toko" on public.stores;
create policy "pemilik toko" on public.stores
  for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());

drop policy if exists "produk milik toko" on public.products;
create policy "produk milik toko" on public.products
  for all using (store_id in (select id from public.stores where owner_id = auth.uid()))
  with check (store_id in (select id from public.stores where owner_id = auth.uid()));

drop policy if exists "penjualan milik toko" on public.sales;
create policy "penjualan milik toko" on public.sales
  for all using (store_id in (select id from public.stores where owner_id = auth.uid()))
  with check (store_id in (select id from public.stores where owner_id = auth.uid()));

drop policy if exists "item milik toko" on public.sale_items;
create policy "item milik toko" on public.sale_items
  for all using (sale_id in (
    select s.id from public.sales s
    join public.stores st on st.id = s.store_id
    where st.owner_id = auth.uid()))
  with check (sale_id in (
    select s.id from public.sales s
    join public.stores st on st.id = s.store_id
    where st.owner_id = auth.uid()));

-- ============ Toko otomatis dibuat saat daftar ============
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.stores (owner_id, name)
  values (new.id, coalesce(new.raw_user_meta_data->>'nama_toko', 'Toko Saya'));
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ============ Transaksi atomik: cek stok, kurangi stok, simpan struk ============
create or replace function public.create_sale(
  p_items jsonb,
  p_paid numeric,
  p_method text default 'tunai'
)
returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_store uuid;
  v_sale uuid;
  v_total numeric := 0;
  v_qty integer;
  item jsonb;
  prod public.products%rowtype;
begin
  select id into v_store from public.stores where owner_id = auth.uid();
  if v_store is null then
    raise exception 'Toko tidak ditemukan';
  end if;

  if p_items is null or jsonb_array_length(p_items) = 0 then
    raise exception 'Keranjang kosong';
  end if;

  -- validasi stok dan hitung total
  for item in select * from jsonb_array_elements(p_items) loop
    v_qty := (item->>'qty')::int;
    select * into prod from public.products
      where id = (item->>'product_id')::uuid and store_id = v_store
      for update;
    if not found then
      raise exception 'Produk tidak valid';
    end if;
    if prod.stock < v_qty then
      raise exception 'Stok % tidak cukup', prod.name;
    end if;
    v_total := v_total + prod.price * v_qty;
  end loop;

  if p_paid < v_total then
    raise exception 'Nominal pembayaran kurang';
  end if;

  insert into public.sales (store_id, cashier_id, total, paid, change_amount, method)
  values (v_store, auth.uid(), v_total, p_paid, p_paid - v_total, coalesce(p_method, 'tunai'))
  returning id into v_sale;

  -- kurangi stok dan simpan item
  for item in select * from jsonb_array_elements(p_items) loop
    v_qty := (item->>'qty')::int;
    select * into prod from public.products
      where id = (item->>'product_id')::uuid and store_id = v_store;

    update public.products set stock = stock - v_qty where id = prod.id;

    insert into public.sale_items (sale_id, product_id, name, qty, price, subtotal)
    values (v_sale, prod.id, prod.name, v_qty, prod.price, prod.price * v_qty);
  end loop;

  return v_sale;
end;
$$;
