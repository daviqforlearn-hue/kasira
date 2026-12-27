-- Preserve store-wide owner/admin access while enforcing explicit branch scope for branch-admin staff.
-- A global store admin (store_members.role=admin) sees all branches; a branch admin only sees assigned branches; cashiers see assigned branch POS data and own shifts/sales.

drop policy if exists activity_logs_manager_branch_read on public.activity_logs;
create policy activity_logs_manager_branch_read on public.activity_logs for select to authenticated
using (
  store_id in (select private.manager_store_ids())
  or private.user_can_access_branch(branch_id,true)
  or (branch_id is null and exists(select 1 from public.stores s where s.id=activity_logs.store_id and s.owner_id=(select auth.uid())))
);

drop policy if exists products_branch_member_read on public.products;
create policy products_branch_member_read on public.products for select to authenticated
using (store_id in (select private.manager_store_ids()) or private.user_can_access_branch(branch_id,false));
drop policy if exists products_branch_manager_insert on public.products;
create policy products_branch_manager_insert on public.products for insert to authenticated
with check (store_id in (select private.manager_store_ids()) or private.user_can_access_branch(branch_id,true));
drop policy if exists products_branch_manager_update on public.products;
create policy products_branch_manager_update on public.products for update to authenticated
using (store_id in (select private.manager_store_ids()) or private.user_can_access_branch(branch_id,true))
with check (store_id in (select private.manager_store_ids()) or private.user_can_access_branch(branch_id,true));
drop policy if exists products_branch_manager_delete on public.products;
create policy products_branch_manager_delete on public.products for delete to authenticated
using (store_id in (select private.manager_store_ids()) or private.user_can_access_branch(branch_id,true));

drop policy if exists categories_branch_member_read on public.product_categories;
create policy categories_branch_member_read on public.product_categories for select to authenticated
using (store_id in (select private.manager_store_ids()) or private.user_can_access_branch(branch_id,false));
drop policy if exists categories_branch_manager_insert on public.product_categories;
create policy categories_branch_manager_insert on public.product_categories for insert to authenticated
with check (store_id in (select private.manager_store_ids()) or private.user_can_access_branch(branch_id,true));
drop policy if exists categories_branch_manager_update on public.product_categories;
create policy categories_branch_manager_update on public.product_categories for update to authenticated
using (store_id in (select private.manager_store_ids()) or private.user_can_access_branch(branch_id,true))
with check (store_id in (select private.manager_store_ids()) or private.user_can_access_branch(branch_id,true));
drop policy if exists categories_branch_manager_delete on public.product_categories;
create policy categories_branch_manager_delete on public.product_categories for delete to authenticated
using (store_id in (select private.manager_store_ids()) or private.user_can_access_branch(branch_id,true));

drop policy if exists product_serials_manager_read on public.product_serials;
create policy product_serials_manager_read on public.product_serials for select to authenticated
using (store_id in (select private.manager_store_ids()) or private.user_can_access_branch(branch_id,true));
drop policy if exists product_serials_branch_manager_insert on public.product_serials;
create policy product_serials_branch_manager_insert on public.product_serials for insert to authenticated
with check (store_id in (select private.manager_store_ids()) or private.user_can_access_branch(branch_id,true));
drop policy if exists product_serials_branch_manager_update on public.product_serials;
create policy product_serials_branch_manager_update on public.product_serials for update to authenticated
using (store_id in (select private.manager_store_ids()) or private.user_can_access_branch(branch_id,true))
with check (store_id in (select private.manager_store_ids()) or private.user_can_access_branch(branch_id,true));
drop policy if exists product_serials_branch_manager_delete on public.product_serials;
create policy product_serials_branch_manager_delete on public.product_serials for delete to authenticated
using (store_id in (select private.manager_store_ids()) or private.user_can_access_branch(branch_id,true));

drop policy if exists inventory_movements_manager_read on public.inventory_movements;
create policy inventory_movements_manager_read on public.inventory_movements for select to authenticated
using (store_id in (select private.manager_store_ids()) or private.user_can_access_branch(branch_id,true));

drop policy if exists rental_assets_branch_read on public.rental_assets;
create policy rental_assets_branch_read on public.rental_assets for select to authenticated
using (store_id in (select private.manager_store_ids()) or private.user_can_access_branch(branch_id,false));
drop policy if exists rental_assets_branch_insert on public.rental_assets;
create policy rental_assets_branch_insert on public.rental_assets for insert to authenticated
with check (store_id in (select private.manager_store_ids()) or private.user_can_access_branch(branch_id,true));
drop policy if exists rental_assets_branch_update on public.rental_assets;
create policy rental_assets_branch_update on public.rental_assets for update to authenticated
using (store_id in (select private.manager_store_ids()) or private.user_can_access_branch(branch_id,true))
with check (store_id in (select private.manager_store_ids()) or private.user_can_access_branch(branch_id,true));
drop policy if exists rental_assets_branch_delete on public.rental_assets;
create policy rental_assets_branch_delete on public.rental_assets for delete to authenticated
using (store_id in (select private.manager_store_ids()) or private.user_can_access_branch(branch_id,true));

drop policy if exists rental_bookings_branch_read on public.rental_bookings;
create policy rental_bookings_branch_read on public.rental_bookings for select to authenticated
using (store_id in (select private.manager_store_ids()) or private.user_can_access_branch(branch_id,false));
drop policy if exists rental_bookings_branch_insert on public.rental_bookings;
create policy rental_bookings_branch_insert on public.rental_bookings for insert to authenticated
with check (store_id in (select private.manager_store_ids()) or private.user_can_access_branch(branch_id,true));
drop policy if exists rental_bookings_branch_update on public.rental_bookings;
create policy rental_bookings_branch_update on public.rental_bookings for update to authenticated
using (store_id in (select private.manager_store_ids()) or private.user_can_access_branch(branch_id,true))
with check (store_id in (select private.manager_store_ids()) or private.user_can_access_branch(branch_id,true));

drop policy if exists rental_maintenance_branch_read on public.rental_maintenance;
create policy rental_maintenance_branch_read on public.rental_maintenance for select to authenticated
using (store_id in (select private.manager_store_ids()) or private.user_can_access_branch(branch_id,false));
drop policy if exists rental_maintenance_branch_insert on public.rental_maintenance;
create policy rental_maintenance_branch_insert on public.rental_maintenance for insert to authenticated
with check (store_id in (select private.manager_store_ids()) or private.user_can_access_branch(branch_id,true));
drop policy if exists rental_maintenance_branch_update on public.rental_maintenance;
create policy rental_maintenance_branch_update on public.rental_maintenance for update to authenticated
using (store_id in (select private.manager_store_ids()) or private.user_can_access_branch(branch_id,true))
with check (store_id in (select private.manager_store_ids()) or private.user_can_access_branch(branch_id,true));
drop policy if exists rental_maintenance_branch_delete on public.rental_maintenance;
create policy rental_maintenance_branch_delete on public.rental_maintenance for delete to authenticated
using (store_id in (select private.manager_store_ids()) or private.user_can_access_branch(branch_id,true));

drop policy if exists rental_payments_branch_read on public.rental_payments;
create policy rental_payments_branch_read on public.rental_payments for select to authenticated
using (store_id in (select private.manager_store_ids()) or private.user_can_access_branch(branch_id,false));
drop policy if exists rental_payments_branch_insert on public.rental_payments;
create policy rental_payments_branch_insert on public.rental_payments for insert to authenticated
with check (store_id in (select private.manager_store_ids()) or private.user_can_access_branch(branch_id,true));

drop policy if exists rental_refunds_branch_read on public.rental_refunds;
create policy rental_refunds_branch_read on public.rental_refunds for select to authenticated
using (store_id in (select private.manager_store_ids()) or private.user_can_access_branch(branch_id,false));
drop policy if exists rental_refunds_branch_insert on public.rental_refunds;
create policy rental_refunds_branch_insert on public.rental_refunds for insert to authenticated
with check (store_id in (select private.manager_store_ids()) or private.user_can_access_branch(branch_id,true));

drop policy if exists promotion_events_branch_read on public.promotion_events;
create policy promotion_events_branch_read on public.promotion_events for select to authenticated
using (store_id in (select private.manager_store_ids()) or private.user_can_access_branch(branch_id,false));
drop policy if exists promotion_events_branch_manager_insert on public.promotion_events;
create policy promotion_events_branch_manager_insert on public.promotion_events for insert to authenticated
with check (store_id in (select private.manager_store_ids()) or private.user_can_access_branch(branch_id,true));
drop policy if exists promotion_events_branch_manager_update on public.promotion_events;
create policy promotion_events_branch_manager_update on public.promotion_events for update to authenticated
using (store_id in (select private.manager_store_ids()) or private.user_can_access_branch(branch_id,true))
with check (store_id in (select private.manager_store_ids()) or private.user_can_access_branch(branch_id,true));
drop policy if exists promotion_events_branch_manager_delete on public.promotion_events;
create policy promotion_events_branch_manager_delete on public.promotion_events for delete to authenticated
using (store_id in (select private.manager_store_ids()) or private.user_can_access_branch(branch_id,true));

drop policy if exists cashier_shift_movements_branch_read on public.cashier_shift_movements;
create policy cashier_shift_movements_branch_read on public.cashier_shift_movements for select to authenticated
using (
  store_id in (select private.manager_store_ids())
  or private.user_can_access_branch(branch_id,true)
  or (
    private.user_can_access_branch(branch_id,false)
    and exists(select 1 from public.cashier_shifts sh
      where sh.id=cashier_shift_movements.shift_id and sh.cashier_id=(select auth.uid()))
  )
);

drop policy if exists cashier_shifts_select_scope on public.cashier_shifts;
create policy cashier_shifts_select_scope on public.cashier_shifts for select to authenticated
using (
  store_id in (select private.member_store_ids())
  and (
    store_id in (select private.manager_store_ids())
    or private.user_can_access_branch(branch_id,true)
    or (private.user_can_access_branch(branch_id,false) and cashier_id=(select auth.uid()))
  )
);

drop policy if exists sales_select_scope on public.sales;
create policy sales_select_scope on public.sales for select to authenticated
using (
  store_id in (select private.member_store_ids())
  and (
    store_id in (select private.manager_store_ids())
    or private.user_can_access_branch(branch_id,true)
    or (private.user_can_access_branch(branch_id,false) and cashier_id=(select auth.uid()))
  )
);

drop policy if exists sale_returns_select_scope on public.sale_returns;
create policy sale_returns_select_scope on public.sale_returns for select to authenticated
using (
  store_id in (select private.member_store_ids())
  and (
    store_id in (select private.manager_store_ids())
    or private.user_can_access_branch(branch_id,true)
    or requested_by=(select auth.uid())
    or exists(select 1 from public.sales s where s.id=sale_returns.sale_id and s.cashier_id=(select auth.uid()))
  )
);
