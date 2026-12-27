-- Keep rental finance/operations and stock transfers manager-only; cashiers retain only their own sales/returns.
drop policy if exists rental_assets_branch_read on public.rental_assets;
create policy rental_assets_branch_read on public.rental_assets for select to authenticated
using (store_id in (select private.manager_store_ids()) or private.user_can_access_branch(branch_id,true));

drop policy if exists rental_bookings_branch_read on public.rental_bookings;
create policy rental_bookings_branch_read on public.rental_bookings for select to authenticated
using (store_id in (select private.manager_store_ids()) or private.user_can_access_branch(branch_id,true));

drop policy if exists rental_maintenance_branch_read on public.rental_maintenance;
create policy rental_maintenance_branch_read on public.rental_maintenance for select to authenticated
using (store_id in (select private.manager_store_ids()) or private.user_can_access_branch(branch_id,true));

drop policy if exists rental_payments_branch_read on public.rental_payments;
create policy rental_payments_branch_read on public.rental_payments for select to authenticated
using (store_id in (select private.manager_store_ids()) or private.user_can_access_branch(branch_id,true));

drop policy if exists rental_refunds_branch_read on public.rental_refunds;
create policy rental_refunds_branch_read on public.rental_refunds for select to authenticated
using (store_id in (select private.manager_store_ids()) or private.user_can_access_branch(branch_id,true));

drop policy if exists inventory_transfers_branch_read on public.inventory_transfers;
create policy inventory_transfers_branch_read on public.inventory_transfers for select to authenticated
using (
  store_id in (select private.manager_store_ids())
  or (
    private.user_can_access_branch(source_branch_id,true)
    and private.user_can_access_branch(destination_branch_id,true)
  )
);

drop policy if exists sale_return_serials_branch_read on public.sale_return_serials;
create policy sale_return_serials_branch_read on public.sale_return_serials for select to authenticated
using (
  exists(
    select 1
    from public.sale_return_items ri
    join public.sale_returns r on r.id=ri.sale_return_id
    where ri.id=sale_return_serials.sale_return_item_id
      and r.store_id in (select private.member_store_ids())
      and (
        r.store_id in (select private.manager_store_ids())
        or private.user_can_access_branch(r.branch_id,true)
        or r.requested_by=(select auth.uid())
        or exists(select 1 from public.sales s where s.id=r.sale_id and s.cashier_id=(select auth.uid()))
      )
  )
);
