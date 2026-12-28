-- FR-024: variant metadata, individual serials, warranty dates and expiry-alert indexes.
alter table public.products drop constraint if exists products_variant_label_check;
alter table public.products add constraint products_variant_label_check check (char_length(variant_label) <= 120);
create table if not exists public.product_serials (
 id uuid primary key default gen_random_uuid(),
 store_id uuid not null references public.stores(id) on delete cascade,
 product_id uuid not null references public.products(id) on delete restrict,
 serial_number text not null,
 status text not null default 'in_stock' check (status in ('in_stock','sold','warranty','returned','lost')),
 sale_item_id uuid references public.sale_items(id) on delete set null,
 warranty_starts_at date,
 warranty_ends_at date,
 note text not null default '',
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 constraint product_serials_serial_not_blank check (length(btrim(serial_number)) between 1 and 120),
 constraint product_serials_warranty_order check (warranty_starts_at is null or warranty_ends_at is null or warranty_ends_at >= warranty_starts_at),
 constraint product_serials_sale_state check ((status = 'sold' and sale_item_id is not null) or (status <> 'sold' and sale_item_id is null))
);
create unique index if not exists product_serials_store_serial_unique on public.product_serials(store_id, lower(btrim(serial_number)));
create index if not exists product_serials_product_status_idx on public.product_serials(store_id, product_id, status);
create index if not exists products_expiry_alert_idx on public.products(store_id, expiry_date) where active and expiry_date is not null;
create or replace function private.validate_product_serial()
returns trigger language plpgsql security definer set search_path = ''
as $function$
declare v_store uuid;
begin
 select p.store_id into v_store from public.products p where p.id = new.product_id;
 if v_store is null or v_store <> new.store_id then raise exception 'Produk serial tidak sesuai dengan toko' using errcode = '23514'; end if;
 new.serial_number := btrim(new.serial_number);
 new.updated_at := now();
 return new;
end;
$function$;
revoke all on function private.validate_product_serial() from public, anon, authenticated;
drop trigger if exists validate_product_serial on public.product_serials;
create trigger validate_product_serial before insert or update of store_id, product_id, serial_number, status, sale_item_id on public.product_serials for each row execute function private.validate_product_serial();
alter table public.product_serials enable row level security;
drop policy if exists "serial: anggota baca" on public.product_serials;
drop policy if exists "serial: pengelola tambah" on public.product_serials;
drop policy if exists "serial: pengelola ubah" on public.product_serials;
drop policy if exists "serial: pengelola hapus" on public.product_serials;
create policy "serial: anggota baca" on public.product_serials for select to authenticated using (store_id in (select private.member_store_ids()));
create policy "serial: pengelola tambah" on public.product_serials for insert to authenticated with check (store_id in (select private.manager_store_ids()));
create policy "serial: pengelola ubah" on public.product_serials for update to authenticated using (store_id in (select private.manager_store_ids())) with check (store_id in (select private.manager_store_ids()));
create policy "serial: pengelola hapus" on public.product_serials for delete to authenticated using (store_id in (select private.manager_store_ids()));
revoke all on table public.product_serials from anon, authenticated;
grant select, insert, update, delete on table public.product_serials to authenticated;
comment on table public.product_serials is 'Unit serial individual untuk FR-024; status dan garansi per unit.';
