alter table public.products add column if not exists variant_label text not null default '', add column if not exists expiry_date date, add column if not exists warranty_months integer;
alter table public.products drop constraint if exists products_warranty_months_check;
alter table public.products add constraint products_warranty_months_check check (warranty_months is null or warranty_months between 0 and 120);
comment on column public.products.variant_label is 'Label varian; varian dengan SKU berbeda disimpan sebagai produk terpisah.';
comment on column public.products.expiry_date is 'Tanggal kedaluwarsa produk jika berlaku.';
comment on column public.products.warranty_months is 'Masa garansi dalam bulan; null berarti tidak ditentukan.';
