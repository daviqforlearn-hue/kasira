alter table public.stores
  add column if not exists tax_enabled boolean not null default false,
  add column if not exists tax_rate numeric(5,2) not null default 0,
  add column if not exists rounding_increment integer not null default 1,
  add column if not exists rounding_mode text not null default 'nearest';

alter table public.stores
  drop constraint if exists stores_tax_rate_range,
  add constraint stores_tax_rate_range check (tax_rate >= 0 and tax_rate <= 100),
  drop constraint if exists stores_rounding_increment_allowed,
  add constraint stores_rounding_increment_allowed check (rounding_increment in (1, 10, 100, 500, 1000)),
  drop constraint if exists stores_rounding_mode_allowed,
  add constraint stores_rounding_mode_allowed check (rounding_mode in ('nearest', 'up', 'down'));

create table if not exists public.customers (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 120),
  phone text not null default '',
  email text not null default '',
  member_code text not null,
  discount_percent numeric(5,2) not null default 0 check (discount_percent >= 0 and discount_percent <= 100),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint customers_member_code_nonempty check (length(btrim(member_code)) between 1 and 32)
);

create unique index if not exists customers_store_member_code_unique
  on public.customers(store_id, lower(btrim(member_code)));
create index if not exists customers_store_name_idx
  on public.customers(store_id, lower(name));
create index if not exists customers_store_phone_idx
  on public.customers(store_id, phone) where phone <> '';

alter table public.customers enable row level security;
revoke all on public.customers from anon, authenticated;
grant select, insert, update, delete on public.customers to authenticated;

drop policy if exists "customers members read" on public.customers;
create policy "customers members read" on public.customers
  for select to authenticated
  using (store_id in (select private.member_store_ids()));

drop policy if exists "customers managers insert" on public.customers;
create policy "customers managers insert" on public.customers
  for insert to authenticated
  with check (store_id in (select private.manager_store_ids()));

drop policy if exists "customers managers update" on public.customers;
create policy "customers managers update" on public.customers
  for update to authenticated
  using (store_id in (select private.manager_store_ids()))
  with check (store_id in (select private.manager_store_ids()));

drop policy if exists "customers managers delete" on public.customers;
create policy "customers managers delete" on public.customers
  for delete to authenticated
  using (store_id in (select private.manager_store_ids()));

alter table public.sales
  add column if not exists subtotal numeric(14,2) not null default 0,
  add column if not exists discount_amount numeric(14,2) not null default 0,
  add column if not exists tax_rate numeric(5,2) not null default 0,
  add column if not exists tax_amount numeric(14,2) not null default 0,
  add column if not exists rounding_adjustment numeric(14,2) not null default 0,
  add column if not exists customer_id uuid references public.customers(id) on delete set null,
  add column if not exists customer_name text not null default '',
  add column if not exists member_discount_percent numeric(5,2) not null default 0;

alter table public.sales
  drop constraint if exists sales_discount_amount_nonnegative,
  add constraint sales_discount_amount_nonnegative check (discount_amount >= 0),
  drop constraint if exists sales_tax_rate_range,
  add constraint sales_tax_rate_range check (tax_rate >= 0 and tax_rate <= 100),
  drop constraint if exists sales_tax_amount_nonnegative,
  add constraint sales_tax_amount_nonnegative check (tax_amount >= 0),
  drop constraint if exists sales_member_discount_range,
  add constraint sales_member_discount_range check (member_discount_percent >= 0 and member_discount_percent <= 100);

alter table public.sale_items
  add column if not exists discount_amount numeric(14,2) not null default 0,
  add column if not exists line_total numeric(14,2) not null default 0;

update public.sales set subtotal = total where subtotal = 0 and total > 0;
update public.sale_items set line_total = subtotal where line_total = 0 and subtotal > 0;

alter table public.sale_items
  drop constraint if exists sale_items_discount_nonnegative,
  add constraint sale_items_discount_nonnegative check (discount_amount >= 0),
  drop constraint if exists sale_items_line_total_nonnegative,
  add constraint sale_items_line_total_nonnegative check (line_total >= 0);
create index if not exists sales_customer_id_idx on public.sales(customer_id) where customer_id is not null;
