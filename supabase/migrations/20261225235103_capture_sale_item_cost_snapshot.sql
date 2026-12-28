alter table public.sale_items
  add column if not exists cost_snapshot numeric(14,2);

create or replace function public.capture_sale_item_cost_snapshot()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_cost numeric(14,2);
  v_store_id uuid;
begin
  if new.product_id is null then
    new.cost_snapshot := null;
    return new;
  end if;

  select s.store_id
    into v_store_id
  from public.sales s
  where s.id = new.sale_id;

  if v_store_id is null then
    raise exception 'Transaksi tidak ditemukan untuk rincian barang';
  end if;

  select p.cost
    into v_cost
  from public.products p
  where p.id = new.product_id
    and p.store_id = v_store_id;

  if not found then
    raise exception 'Produk tidak ditemukan pada toko transaksi';
  end if;

  new.cost_snapshot := round(v_cost, 2);
  return new;
end;
$$;

revoke all on function public.capture_sale_item_cost_snapshot() from public, anon, authenticated;

drop trigger if exists trg_capture_sale_item_cost_snapshot on public.sale_items;
create trigger trg_capture_sale_item_cost_snapshot
before insert on public.sale_items
for each row
execute function public.capture_sale_item_cost_snapshot();
