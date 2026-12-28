-- Remove permissive branch-wide FOR ALL policies that OR-ed around role-specific policies.
-- Existing explicit member-read and manager-write policies remain the source of access.

drop policy if exists activity_logs_branch_scope on public.activity_logs;
drop policy if exists cashier_shift_movements_branch_scope on public.cashier_shift_movements;
drop policy if exists customers_branch_scope on public.customers;
drop policy if exists inventory_movements_branch_scope on public.inventory_movements;
drop policy if exists product_categories_branch_scope on public.product_categories;
drop policy if exists products_branch_scope on public.products;
drop policy if exists promotion_events_branch_scope on public.promotion_events;
drop policy if exists rental_assets_branch_scope on public.rental_assets;
drop policy if exists rental_bookings_branch_scope on public.rental_bookings;
drop policy if exists rental_maintenance_branch_scope on public.rental_maintenance;
drop policy if exists rental_payments_branch_scope on public.rental_payments;
drop policy if exists rental_refunds_branch_scope on public.rental_refunds;
drop policy if exists product_serials_branch_scope on public.product_serials;
drop policy if exists sale_receipt_shares_branch_scope on public.sale_receipt_shares;

-- Stock movements and serial inventory are manager-only; POS checkout uses guarded RPCs.
drop policy if exists "stok: anggota baca" on public.inventory_movements;
create policy inventory_movements_manager_read
on public.inventory_movements for select to authenticated
using (
  store_id in (select private.manager_store_ids())
  and private.user_can_access_branch(branch_id,true)
);

drop policy if exists "serial: anggota baca" on public.product_serials;
create policy product_serials_manager_read
on public.product_serials for select to authenticated
using (
  store_id in (select private.manager_store_ids())
  and private.user_can_access_branch(branch_id,true)
);

-- Share tokens are only read/written through server-side service-role actions and atomic RPCs.
revoke all on public.sale_receipt_shares from anon,authenticated;
