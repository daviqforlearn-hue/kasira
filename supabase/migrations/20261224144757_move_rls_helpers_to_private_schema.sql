create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

create or replace function private.manager_store_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select s.id
  from public.stores s
  where s.owner_id = (select auth.uid())
  union
  select m.store_id
  from public.store_members m
  where m.user_id = (select auth.uid())
    and m.active = true
    and m.role = 'admin'
$$;

create or replace function private.member_store_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select s.id
  from public.stores s
  where s.owner_id = (select auth.uid())
  union
  select m.store_id
  from public.store_members m
  where m.user_id = (select auth.uid())
    and m.active = true
$$;

revoke all on function private.manager_store_ids() from public, anon, authenticated;
revoke all on function private.member_store_ids() from public, anon, authenticated;
grant execute on function private.manager_store_ids() to authenticated;
grant execute on function private.member_store_ids() to authenticated;

alter policy "log: anggota tulis" on public.activity_logs
  with check (
    store_id in (select private.member_store_ids())
    and user_id = (select auth.uid())
  );
alter policy "log: pengelola baca" on public.activity_logs
  using (store_id in (select private.manager_store_ids()));

alter policy "stok: anggota baca" on public.inventory_movements
  using (store_id in (select private.member_store_ids()));

alter policy "produk: anggota baca" on public.products
  using (store_id in (select private.member_store_ids()));
alter policy "produk: pengelola hapus" on public.products
  using (store_id in (select private.manager_store_ids()));
alter policy "produk: pengelola tambah" on public.products
  with check (store_id in (select private.manager_store_ids()));
alter policy "produk: pengelola ubah" on public.products
  using (store_id in (select private.manager_store_ids()))
  with check (store_id in (select private.manager_store_ids()));

alter policy "item: lihat" on public.sale_items
  using (
    sale_id in (
      select s.id from public.sales s
      where s.store_id in (select private.member_store_ids())
    )
  );
alter policy "item: tambah" on public.sale_items
  with check (
    sale_id in (
      select s.id from public.sales s
      where s.store_id in (select private.member_store_ids())
    )
  );

alter policy "penjualan: lihat" on public.sales
  using (store_id in (select private.member_store_ids()));
alter policy "penjualan: tambah" on public.sales
  with check (store_id in (select private.member_store_ids()));

alter policy "anggota: hapus" on public.store_members
  using (store_id in (select private.manager_store_ids()));
alter policy "anggota: lihat" on public.store_members
  using (
    user_id = (select auth.uid())
    or store_id in (select private.manager_store_ids())
  );
alter policy "anggota: tambah" on public.store_members
  with check (store_id in (select private.manager_store_ids()));
alter policy "anggota: ubah" on public.store_members
  using (store_id in (select private.manager_store_ids()))
  with check (store_id in (select private.manager_store_ids()));

alter policy "toko: anggota baca" on public.stores
  using (id in (select private.member_store_ids()));
alter policy "toko: pengelola ubah" on public.stores
  using (id in (select private.manager_store_ids()))
  with check (id in (select private.manager_store_ids()));

create or replace function public.request_cancel(p_sale uuid, p_alasan text)
returns void
language plpgsql
security definer
set search_path = 'public'
as $$
begin
  update public.sales
    set status = 'menunggu_batal', alasan_batal = coalesce(p_alasan, '')
    where id = p_sale
      and status = 'selesai'
      and store_id in (select private.member_store_ids());
  if not found then
    raise exception 'Transaksi tidak bisa dibatalkan';
  end if;
end;
$$;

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
     or v_store not in (select private.manager_store_ids()) then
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

drop function public.manager_store_ids();
drop function public.member_store_ids();
