
alter table public.products
  add column min_stock integer not null default 0
  check (min_stock >= 0 and min_stock <= 1000000000);

grant insert (min_stock) on public.products to authenticated;
grant update (min_stock) on public.products to authenticated;

create index products_low_stock_lookup_idx
  on public.products(store_id, stock, min_stock)
  where min_stock > 0;
