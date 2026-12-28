-- NFR-001: indexed server-side product search and bounded low-stock results.
create extension if not exists pg_trgm with schema extensions;

create index if not exists products_active_name_trgm_idx
  on public.products using gin (name extensions.gin_trgm_ops)
  where active = true;

create index if not exists products_active_sku_trgm_idx
  on public.products using gin (sku extensions.gin_trgm_ops)
  where active = true;

create or replace function public.list_low_stock_products(p_store_id uuid)
returns table (
  id uuid,
  sku text,
  name text,
  stock integer,
  min_stock integer
)
language sql
stable
security invoker
set search_path = ''
as $function$
  select p.id, p.sku, p.name, p.stock, p.min_stock
  from public.products p
  where p.store_id = p_store_id
    and p.active = true
    and p.min_stock > 0
    and p.stock <= p.min_stock
  order by p.stock asc, p.name asc
  limit 50;
$function$;

revoke all on function public.list_low_stock_products(uuid) from public, anon, authenticated;
grant execute on function public.list_low_stock_products(uuid) to authenticated;
