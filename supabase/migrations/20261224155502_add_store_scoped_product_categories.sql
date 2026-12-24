
create table public.product_categories (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 80),
  created_at timestamptz not null default now(),
  unique (id,store_id)
);

create unique index product_categories_store_name_uidx
  on public.product_categories(store_id, lower(btrim(name)));
create index product_categories_store_created_idx
  on public.product_categories(store_id, created_at desc);

alter table public.product_categories enable row level security;

create policy "category members read"
on public.product_categories for select to authenticated
using (store_id in (select private.member_store_ids()));

create policy "category managers insert"
on public.product_categories for insert to authenticated
with check (store_id in (select private.manager_store_ids()));

create policy "category managers update"
on public.product_categories for update to authenticated
using (store_id in (select private.manager_store_ids()))
with check (store_id in (select private.manager_store_ids()));

create policy "category managers delete"
on public.product_categories for delete to authenticated
using (store_id in (select private.manager_store_ids()));

grant select,insert,update,delete on public.product_categories to authenticated;

alter table public.products
  add column category_id uuid references public.product_categories(id) on delete set null;
grant select (category_id) on public.products to authenticated;
grant insert (category_id) on public.products to authenticated;
grant update (category_id) on public.products to authenticated;
create index products_store_category_idx on public.products(store_id,category_id);

create or replace function public.ensure_product_category_store()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.category_id is not null and not exists (
    select 1 from public.product_categories c
    where c.id=new.category_id and c.store_id=new.store_id
  ) then
    raise exception 'Kategori tidak ditemukan atau berasal dari toko lain' using errcode = '23503';
  end if;
  return new;
end;
$$;

create trigger products_validate_category_store
before insert or update of category_id,store_id on public.products
for each row execute function public.ensure_product_category_store();
