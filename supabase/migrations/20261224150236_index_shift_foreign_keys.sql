create index if not exists idx_cashier_shifts_cashier_id
  on public.cashier_shifts(cashier_id);
create index if not exists idx_shift_movements_user_id
  on public.cashier_shift_movements(user_id);
create index if not exists idx_shift_movements_reference_sale_id
  on public.cashier_shift_movements(reference_sale_id);
