-- Kasira v6: rapikan policy RLS, hilangkan policy permissive yang tumpang tindih,
-- dan batasi operasi langsung melalui Data API sesuai kebutuhan aplikasi.

-- Pastikan semua policy hanya berlaku untuk sesi authenticated.
drop policy if exists "toko: anggota baca" on public.stores;
drop policy if exists "toko: pengelola ubah" on public.stores;
create policy "toko: anggota baca" on public.stores
  for select to authenticated
  using (id in (select public.member_store_ids()));
create policy "toko: pengelola ubah" on public.stores
  for update to authenticated
  using (id in (select public.manager_store_ids()))
  with check (id in (select public.manager_store_ids()));

drop policy if exists "produk: anggota baca" on public.products;
drop policy if exists "produk: pengelola tulis" on public.products;
create policy "produk: anggota baca" on public.products
  for select to authenticated
  using (store_id in (select public.member_store_ids()));
create policy "produk: pengelola tambah" on public.products
  for insert to authenticated
  with check (store_id in (select public.manager_store_ids()));
create policy "produk: pengelola ubah" on public.products
  for update to authenticated
  using (store_id in (select public.manager_store_ids()))
  with check (store_id in (select public.manager_store_ids()));
create policy "produk: pengelola hapus" on public.products
  for delete to authenticated
  using (store_id in (select public.manager_store_ids()));

drop policy if exists "penjualan: anggota" on public.sales;
drop policy if exists "penjualan: lihat" on public.sales;
drop policy if exists "penjualan: tambah" on public.sales;
create policy "penjualan: lihat" on public.sales
  for select to authenticated
  using (store_id in (select public.member_store_ids()));
create policy "penjualan: tambah" on public.sales
  for insert to authenticated
  with check (store_id in (select public.member_store_ids()));

drop policy if exists "item: anggota" on public.sale_items;
drop policy if exists "item: lihat" on public.sale_items;
drop policy if exists "item: tambah" on public.sale_items;
create policy "item: lihat" on public.sale_items
  for select to authenticated
  using (sale_id in (
    select s.id from public.sales s
    where s.store_id in (select public.member_store_ids())
  ));
create policy "item: tambah" on public.sale_items
  for insert to authenticated
  with check (sale_id in (
    select s.id from public.sales s
    where s.store_id in (select public.member_store_ids())
  ));

drop policy if exists "anggota: lihat" on public.store_members;
drop policy if exists "anggota: kelola" on public.store_members;
create policy "anggota: lihat" on public.store_members
  for select to authenticated
  using (user_id = (select auth.uid())
    or store_id in (select public.manager_store_ids()));
create policy "anggota: tambah" on public.store_members
  for insert to authenticated
  with check (store_id in (select public.manager_store_ids()));
create policy "anggota: ubah" on public.store_members
  for update to authenticated
  using (store_id in (select public.manager_store_ids()))
  with check (store_id in (select public.manager_store_ids()));
create policy "anggota: hapus" on public.store_members
  for delete to authenticated
  using (store_id in (select public.manager_store_ids()));

drop policy if exists "log: pengelola baca" on public.activity_logs;
drop policy if exists "log: anggota tulis" on public.activity_logs;
create policy "log: pengelola baca" on public.activity_logs
  for select to authenticated
  using (store_id in (select public.manager_store_ids()));
create policy "log: anggota tulis" on public.activity_logs
  for insert to authenticated
  with check (
    store_id in (select public.member_store_ids())
    and user_id = (select auth.uid())
  );

-- Cabut akses tabel dari visitor anonim; berikan hanya operasi yang dipakai aplikasi.
revoke all on table public.stores, public.products, public.sales,
  public.sale_items, public.store_members, public.activity_logs,
  public.login_attempts from anon;

revoke all on table public.stores, public.products, public.sales,
  public.sale_items, public.store_members, public.activity_logs,
  public.login_attempts from authenticated;

grant select, update on table public.stores to authenticated;
grant select, insert, update, delete on table public.products to authenticated;
grant select, insert on table public.sales to authenticated;
grant select, insert on table public.sale_items to authenticated;
grant select, insert, update, delete on table public.store_members to authenticated;
grant select, insert on table public.activity_logs to authenticated;

-- Login-attempt data hanya boleh disentuh fungsi backend/service role.
revoke all on table public.login_attempts from anon, authenticated;
