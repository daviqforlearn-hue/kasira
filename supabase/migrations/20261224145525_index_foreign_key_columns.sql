create index if not exists idx_activity_logs_user_id
  on public.activity_logs (user_id);
create index if not exists idx_inventory_movements_user_id
  on public.inventory_movements (user_id);
create index if not exists idx_sale_items_product_id
  on public.sale_items (product_id);
create index if not exists idx_sales_cashier_id
  on public.sales (cashier_id);
create index if not exists idx_store_members_user_active
  on public.store_members (user_id, active);
