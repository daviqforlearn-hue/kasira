-- Branch-scoped reads for rental operations, promotion events and cashier cash movements.
-- Managers can review the full store; staff can only read records in branches they belong to.
drop policy if exists rental_assets_read on public.rental_assets;
create policy rental_assets_branch_read on public.rental_assets for select to authenticated
using (store_id in (select private.manager_store_ids()) or private.user_can_access_branch(branch_id,false));

drop policy if exists rental_bookings_read on public.rental_bookings;
create policy rental_bookings_branch_read on public.rental_bookings for select to authenticated
using (store_id in (select private.manager_store_ids()) or private.user_can_access_branch(branch_id,false));

drop policy if exists rental_maintenance_read on public.rental_maintenance;
create policy rental_maintenance_branch_read on public.rental_maintenance for select to authenticated
using (store_id in (select private.manager_store_ids()) or private.user_can_access_branch(branch_id,false));

drop policy if exists rental_payments_read on public.rental_payments;
create policy rental_payments_branch_read on public.rental_payments for select to authenticated
using (store_id in (select private.manager_store_ids()) or private.user_can_access_branch(branch_id,false));

drop policy if exists rental_refunds_read on public.rental_refunds;
create policy rental_refunds_branch_read on public.rental_refunds for select to authenticated
using (store_id in (select private.manager_store_ids()) or private.user_can_access_branch(branch_id,false));

drop policy if exists promotion_events_members_read on public.promotion_events;
create policy promotion_events_branch_read on public.promotion_events for select to authenticated
using (store_id in (select private.manager_store_ids()) or private.user_can_access_branch(branch_id,false));

drop policy if exists "shift movement: kasir shift sendiri atau pengelola" on public.cashier_shift_movements;
create policy cashier_shift_movements_branch_read on public.cashier_shift_movements for select to authenticated
using (
  private.user_can_access_branch(branch_id,false)
  and (
    store_id in (select private.manager_store_ids())
    or exists (select 1 from public.cashier_shifts sh
      where sh.id=cashier_shift_movements.shift_id and sh.cashier_id=(select auth.uid()))
  )
);
