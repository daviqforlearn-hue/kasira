-- Enforce the explicit branch assignment for branch-admin reads and writes.
-- Store-level admin membership must not bypass branch_members assignments.
drop policy if exists "log: pengelola baca" on public.activity_logs;
create policy activity_logs_manager_branch_read on public.activity_logs for select to authenticated
using (
  private.user_can_access_branch(branch_id,true)
  or (
    branch_id is null
    and exists(select 1 from public.stores s where s.id=activity_logs.store_id and s.owner_id=(select auth.uid()))
  )
);

drop policy if exists products_branch_member_read on public.products;
create policy products_branch_member_read on public.products for select to authenticated
using (private.user_can_access_branch(branch_id,false));
drop policy if exists "produk: pengelola tambah" on public.products;
create policy products_branch_manager_insert on public.products for insert to authenticated
with check (private.user_can_access_branch(branch_id,true));
drop policy if exists "produk: pengelola ubah" on public.products;
create policy products_branch_manager_update on public.products for update to authenticated
using (private.user_can_access_branch(branch_id,true))
with check (private.user_can_access_branch(branch_id,true));
drop policy if exists "produk: pengelola hapus" on public.products;
create policy products_branch_manager_delete on public.products for delete to authenticated
using (private.user_can_access_branch(branch_id,true));

drop policy if exists categories_branch_member_read on public.product_categories;
create policy categories_branch_member_read on public.product_categories for select to authenticated
using (private.user_can_access_branch(branch_id,false));
drop policy if exists "category managers insert" on public.product_categories;
create policy categories_branch_manager_insert on public.product_categories for insert to authenticated
with check (private.user_can_access_branch(branch_id,true));
drop policy if exists "category managers update" on public.product_categories;
create policy categories_branch_manager_update on public.product_categories for update to authenticated
using (private.user_can_access_branch(branch_id,true))
with check (private.user_can_access_branch(branch_id,true));
drop policy if exists "category managers delete" on public.product_categories;
create policy categories_branch_manager_delete on public.product_categories for delete to authenticated
using (private.user_can_access_branch(branch_id,true));

drop policy if exists "serial: pengelola tambah" on public.product_serials;
create policy product_serials_branch_manager_insert on public.product_serials for insert to authenticated
with check (private.user_can_access_branch(branch_id,true));
drop policy if exists "serial: pengelola ubah" on public.product_serials;
create policy product_serials_branch_manager_update on public.product_serials for update to authenticated
using (private.user_can_access_branch(branch_id,true))
with check (private.user_can_access_branch(branch_id,true));
drop policy if exists "serial: pengelola hapus" on public.product_serials;
create policy product_serials_branch_manager_delete on public.product_serials for delete to authenticated
using (private.user_can_access_branch(branch_id,true));

drop policy if exists rental_assets_branch_read on public.rental_assets;
create policy rental_assets_branch_read on public.rental_assets for select to authenticated
using (private.user_can_access_branch(branch_id,false));
drop policy if exists rental_assets_insert on public.rental_assets;
create policy rental_assets_branch_insert on public.rental_assets for insert to authenticated
with check (private.user_can_access_branch(branch_id,true));
drop policy if exists rental_assets_update on public.rental_assets;
create policy rental_assets_branch_update on public.rental_assets for update to authenticated
using (private.user_can_access_branch(branch_id,true))
with check (private.user_can_access_branch(branch_id,true));
drop policy if exists rental_assets_delete on public.rental_assets;
create policy rental_assets_branch_delete on public.rental_assets for delete to authenticated
using (private.user_can_access_branch(branch_id,true));

drop policy if exists rental_bookings_branch_read on public.rental_bookings;
create policy rental_bookings_branch_read on public.rental_bookings for select to authenticated
using (private.user_can_access_branch(branch_id,false));
drop policy if exists rental_bookings_insert on public.rental_bookings;
create policy rental_bookings_branch_insert on public.rental_bookings for insert to authenticated
with check (private.user_can_access_branch(branch_id,true));
drop policy if exists rental_bookings_update on public.rental_bookings;
create policy rental_bookings_branch_update on public.rental_bookings for update to authenticated
using (private.user_can_access_branch(branch_id,true))
with check (private.user_can_access_branch(branch_id,true));

drop policy if exists rental_maintenance_branch_read on public.rental_maintenance;
create policy rental_maintenance_branch_read on public.rental_maintenance for select to authenticated
using (private.user_can_access_branch(branch_id,false));
drop policy if exists rental_maintenance_insert on public.rental_maintenance;
create policy rental_maintenance_branch_insert on public.rental_maintenance for insert to authenticated
with check (private.user_can_access_branch(branch_id,true));
drop policy if exists rental_maintenance_update on public.rental_maintenance;
create policy rental_maintenance_branch_update on public.rental_maintenance for update to authenticated
using (private.user_can_access_branch(branch_id,true))
with check (private.user_can_access_branch(branch_id,true));
drop policy if exists rental_maintenance_delete on public.rental_maintenance;
create policy rental_maintenance_branch_delete on public.rental_maintenance for delete to authenticated
using (private.user_can_access_branch(branch_id,true));

drop policy if exists rental_payments_branch_read on public.rental_payments;
create policy rental_payments_branch_read on public.rental_payments for select to authenticated
using (private.user_can_access_branch(branch_id,false));
drop policy if exists rental_payments_insert on public.rental_payments;
create policy rental_payments_branch_insert on public.rental_payments for insert to authenticated
with check (private.user_can_access_branch(branch_id,true));

drop policy if exists rental_refunds_branch_read on public.rental_refunds;
create policy rental_refunds_branch_read on public.rental_refunds for select to authenticated
using (private.user_can_access_branch(branch_id,false));
drop policy if exists rental_refunds_insert on public.rental_refunds;
create policy rental_refunds_branch_insert on public.rental_refunds for insert to authenticated
with check (private.user_can_access_branch(branch_id,true));

drop policy if exists promotion_events_branch_read on public.promotion_events;
create policy promotion_events_branch_read on public.promotion_events for select to authenticated
using (private.user_can_access_branch(branch_id,false));
drop policy if exists promotion_events_managers_insert on public.promotion_events;
create policy promotion_events_branch_manager_insert on public.promotion_events for insert to authenticated
with check (private.user_can_access_branch(branch_id,true));
drop policy if exists promotion_events_managers_update on public.promotion_events;
create policy promotion_events_branch_manager_update on public.promotion_events for update to authenticated
using (private.user_can_access_branch(branch_id,true))
with check (private.user_can_access_branch(branch_id,true));
drop policy if exists promotion_events_managers_delete on public.promotion_events;
create policy promotion_events_branch_manager_delete on public.promotion_events for delete to authenticated
using (private.user_can_access_branch(branch_id,true));
