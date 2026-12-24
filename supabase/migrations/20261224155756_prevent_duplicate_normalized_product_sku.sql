
create unique index products_store_normalized_sku_uidx
  on public.products(store_id, lower(btrim(sku)))
  where btrim(sku) <> '';
