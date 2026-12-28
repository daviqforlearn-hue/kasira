-- Kasira v8: cegah perubahan stok langsung melalui Data API.
-- Terapkan SETELAH Server Action restock versi baru aktif di production.

revoke update on table public.products from authenticated;
grant update (sku, name, price, cost) on table public.products to authenticated;
