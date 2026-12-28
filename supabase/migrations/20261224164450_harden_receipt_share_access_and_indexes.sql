-- Explicitly document service-role-only access and index all receipt-share foreign keys.
create index if not exists sale_receipt_shares_sale_id_idx
  on public.sale_receipt_shares(sale_id);

create index if not exists sale_receipt_shares_created_by_idx
  on public.sale_receipt_shares(created_by)
  where created_by is not null;

create policy "service role manages receipt shares"
  on public.sale_receipt_shares
  for all
  to service_role
  using (true)
  with check (true);
