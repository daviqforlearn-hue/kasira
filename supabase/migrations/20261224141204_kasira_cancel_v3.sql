-- Kasira · migrasi v3: pembatalan transaksi dengan persetujuan, penjualan tidak bisa diubah langsung
-- Jalankan SETELAH migration-v2.sql. Aman dijalankan ulang.

alter table public.sales add column if not exists status text not null default 'selesai'
  check (status in ('selesai', 'menunggu_batal', 'dibatalkan'));
alter table public.sales add column if not exists alasan_batal text not null default '';

-- Kasir hanya boleh melihat dan menambah penjualan. Perubahan status hanya lewat fungsi di bawah.
drop policy if exists "penjualan: anggota" on public.sales;
drop policy if exists "penjualan: lihat" on public.sales;
drop policy if exists "penjualan: tambah" on public.sales;
create policy "penjualan: lihat" on public.sales for select
  using (store_id in (select public.member_store_ids()));
create policy "penjualan: tambah" on public.sales for insert
  with check (store_id in (select public.member_store_ids()));

drop policy if exists "item: anggota" on public.sale_items;
drop policy if exists "item: lihat" on public.sale_items;
drop policy if exists "item: tambah" on public.sale_items;
create policy "item: lihat" on public.sale_items for select
  using (sale_id in (select s.id from public.sales s where s.store_id in (select public.member_store_ids())));
create policy "item: tambah" on public.sale_items for insert
  with check (sale_id in (select s.id from public.sales s where s.store_id in (select public.member_store_ids())));

-- Kasir mengajukan pembatalan
create or replace function public.request_cancel(p_sale uuid, p_alasan text)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.sales
    set status = 'menunggu_batal', alasan_batal = coalesce(p_alasan, '')
    where id = p_sale and status = 'selesai'
      and store_id in (select public.member_store_ids());
  if not found then
    raise exception 'Transaksi tidak bisa dibatalkan';
  end if;
end;
$$;

-- Pemilik atau admin menyetujui (stok dikembalikan) atau menolak
create or replace function public.resolve_cancel(p_sale uuid, p_setuju boolean)
returns void language plpgsql security definer set search_path = public as $$
declare it record;
begin
  if not exists (
    select 1 from public.sales
    where id = p_sale and status = 'menunggu_batal'
      and store_id in (select public.manager_store_ids())
  ) then
    raise exception 'Pengajuan tidak bisa diproses';
  end if;

  if p_setuju then
    for it in select product_id, qty from public.sale_items
      where sale_id = p_sale and product_id is not null loop
      update public.products set stock = stock + it.qty where id = it.product_id;
    end loop;
    update public.sales set status = 'dibatalkan' where id = p_sale;
  else
    update public.sales set status = 'selesai', alasan_batal = '' where id = p_sale;
  end if;
end;
$$;

grant execute on function public.request_cancel(uuid, text), public.resolve_cancel(uuid, boolean) to authenticated;
