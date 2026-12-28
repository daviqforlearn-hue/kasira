-- Kasira · migrasi v2: anggota toko (kasir/admin), log aktivitas, logo toko, kunci login
-- Jalankan SETELAH schema.sql di SQL Editor. Aman dijalankan ulang.

alter table public.stores add column if not exists logo_url text;

create table if not exists public.store_members (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  email text not null default '',
  role text not null check (role in ('admin', 'kasir')),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (store_id, user_id)
);

create table if not exists public.activity_logs (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  action text not null,
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists activity_logs_store_idx on public.activity_logs(store_id, created_at desc);

create table if not exists public.login_attempts (
  email text primary key,
  failed integer not null default 0,
  locked_until timestamptz
);

alter table public.store_members enable row level security;
alter table public.activity_logs enable row level security;
alter table public.login_attempts enable row level security;

-- ============ Fungsi bantu (security definer agar tidak rekursif di RLS) ============
create or replace function public.member_store_ids()
returns setof uuid language sql stable security definer set search_path = public as $$
  select id from public.stores where owner_id = auth.uid()
  union
  select store_id from public.store_members where user_id = auth.uid() and active
$$;

create or replace function public.manager_store_ids()
returns setof uuid language sql stable security definer set search_path = public as $$
  select id from public.stores where owner_id = auth.uid()
  union
  select store_id from public.store_members where user_id = auth.uid() and active and role = 'admin'
$$;

-- ============ Ganti aturan akses ============
drop policy if exists "pemilik toko" on public.stores;
drop policy if exists "toko: anggota baca" on public.stores;
drop policy if exists "toko: pengelola ubah" on public.stores;
create policy "toko: anggota baca" on public.stores for select
  using (id in (select public.member_store_ids()));
create policy "toko: pengelola ubah" on public.stores for update
  using (id in (select public.manager_store_ids()))
  with check (id in (select public.manager_store_ids()));

drop policy if exists "produk milik toko" on public.products;
drop policy if exists "produk: anggota baca" on public.products;
drop policy if exists "produk: pengelola tulis" on public.products;
create policy "produk: anggota baca" on public.products for select
  using (store_id in (select public.member_store_ids()));
create policy "produk: pengelola tulis" on public.products for all
  using (store_id in (select public.manager_store_ids()))
  with check (store_id in (select public.manager_store_ids()));

drop policy if exists "penjualan milik toko" on public.sales;
drop policy if exists "penjualan: anggota" on public.sales;
create policy "penjualan: anggota" on public.sales for all
  using (store_id in (select public.member_store_ids()))
  with check (store_id in (select public.member_store_ids()));

drop policy if exists "item milik toko" on public.sale_items;
drop policy if exists "item: anggota" on public.sale_items;
create policy "item: anggota" on public.sale_items for all
  using (sale_id in (select s.id from public.sales s where s.store_id in (select public.member_store_ids())))
  with check (sale_id in (select s.id from public.sales s where s.store_id in (select public.member_store_ids())));

drop policy if exists "anggota: lihat" on public.store_members;
drop policy if exists "anggota: kelola" on public.store_members;
create policy "anggota: lihat" on public.store_members for select
  using (user_id = auth.uid() or store_id in (select public.manager_store_ids()));
create policy "anggota: kelola" on public.store_members for all
  using (store_id in (select public.manager_store_ids()))
  with check (store_id in (select public.manager_store_ids()));

drop policy if exists "log: pengelola baca" on public.activity_logs;
drop policy if exists "log: anggota tulis" on public.activity_logs;
create policy "log: pengelola baca" on public.activity_logs for select
  using (store_id in (select public.manager_store_ids()));
create policy "log: anggota tulis" on public.activity_logs for insert
  with check (store_id in (select public.member_store_ids()) and user_id = auth.uid());
-- tidak ada policy update/delete pada log: log tidak bisa diubah dari aplikasi

-- ============ Toko untuk akun staf tidak dibuat otomatis ============
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if coalesce(new.raw_user_meta_data->>'staff', '') = 'true' then
    return new;
  end if;
  insert into public.stores (owner_id, name)
  values (new.id, coalesce(new.raw_user_meta_data->>'nama_toko', 'Toko Saya'));
  return new;
end;
$$;

-- ============ Transaksi: sekarang bisa dipakai kasir (validasi keanggotaan di dalam fungsi) ============
create or replace function public.create_sale(
  p_items jsonb,
  p_paid numeric,
  p_method text default 'tunai'
)
returns uuid
language plpgsql
security definer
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
  select id into v_store from public.stores
    where id in (select public.member_store_ids()) limit 1;
  if v_store is null then
    raise exception 'Toko tidak ditemukan';
  end if;

  if p_items is null or jsonb_array_length(p_items) = 0 then
    raise exception 'Keranjang kosong';
  end if;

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

-- ============ Kunci login 5 kali gagal, 15 menit ============
create or replace function public.login_blocked(p_email text)
returns boolean language sql security definer set search_path = public as $$
  select exists(select 1 from public.login_attempts
    where email = lower(p_email) and locked_until > now())
$$;

create or replace function public.login_failed(p_email text)
returns void language plpgsql security definer set search_path = public as $$
declare v_fail integer;
begin
  insert into public.login_attempts (email, failed) values (lower(p_email), 1)
  on conflict (email) do update set failed = public.login_attempts.failed + 1
  returning failed into v_fail;
  if v_fail >= 5 then
    update public.login_attempts
      set failed = 0, locked_until = now() + interval '15 minutes'
      where email = lower(p_email);
  end if;
end;
$$;

create or replace function public.login_succeeded(p_email text)
returns void language sql security definer set search_path = public as $$
  delete from public.login_attempts where email = lower(p_email)
$$;

grant execute on function public.login_blocked(text), public.login_failed(text), public.login_succeeded(text)
  to anon, authenticated;
