-- FR-022: private, expiring, revocable links for public receipt viewing.
create table if not exists public.sale_receipt_shares (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  sale_id uuid not null references public.sales(id) on delete cascade,
  token_hash text not null unique
    check (token_hash ~ '^[0-9a-f]{64}$'),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  constraint sale_receipt_shares_expiry_after_creation
    check (expires_at > created_at)
);

create index if not exists sale_receipt_shares_store_sale_idx
  on public.sale_receipt_shares(store_id, sale_id, created_at desc);

alter table public.sale_receipt_shares enable row level security;
revoke all on public.sale_receipt_shares from public, anon, authenticated;
grant select, insert, update on public.sale_receipt_shares to service_role;
