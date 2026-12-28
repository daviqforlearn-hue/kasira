-- Enforce SRS cashier visibility: own sales/shifts, plus one exact receipt lookup for return.
-- Remove permissive FOR ALL branch policies whose SELECT rules OR-ed around own-cashier policies.
drop policy if exists sales_branch_scope on public.sales;
drop policy if exists "penjualan: lihat" on public.sales;
create policy sales_select_scope
on public.sales for select to authenticated
using (
  store_id in (select private.member_store_ids())
  and private.user_can_access_branch(branch_id,false)
  and (
    cashier_id = auth.uid()
    or store_id in (select private.manager_store_ids())
  )
);
revoke insert,update,delete on public.sales from anon,authenticated;
grant select on public.sales to authenticated;

drop policy if exists cashier_shifts_branch_scope on public.cashier_shifts;
drop policy if exists "shift: anggota lihat shift sendiri atau pengelola" on public.cashier_shifts;
create policy cashier_shifts_select_scope
on public.cashier_shifts for select to authenticated
using (
  store_id in (select private.member_store_ids())
  and private.user_can_access_branch(branch_id,false)
  and (
    cashier_id = auth.uid()
    or store_id in (select private.manager_store_ids())
  )
);
revoke insert,update,delete on public.cashier_shifts from anon,authenticated;
grant select on public.cashier_shifts to authenticated;

drop policy if exists sale_returns_branch_scope on public.sale_returns;
drop policy if exists "store members read sale returns" on public.sale_returns;
create policy sale_returns_select_scope
on public.sale_returns for select to authenticated
using (
  store_id in (select private.member_store_ids())
  and private.user_can_access_branch(branch_id,false)
  and (
    requested_by = auth.uid()
    or exists (
      select 1 from public.sales s
      where s.id = sale_returns.sale_id and s.cashier_id = auth.uid()
    )
    or store_id in (select private.manager_store_ids())
  )
);
revoke insert,update,delete on public.sale_returns from anon,authenticated;
grant select on public.sale_returns to authenticated;

drop policy if exists "store members read sale return items" on public.sale_return_items;
create policy sale_return_items_select_scope
on public.sale_return_items for select to authenticated
using (
  exists (
    select 1 from public.sale_returns r
    where r.id = sale_return_items.sale_return_id
      and r.store_id in (select private.member_store_ids())
  )
);
revoke insert,update,delete on public.sale_return_items from anon,authenticated;
grant select on public.sale_return_items to authenticated;
