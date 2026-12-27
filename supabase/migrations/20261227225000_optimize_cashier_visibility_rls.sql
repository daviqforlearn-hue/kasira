-- Cache auth.uid() once per statement in the tightened cashier visibility policies.
alter policy sales_select_scope on public.sales
using (
  store_id in (select private.member_store_ids())
  and private.user_can_access_branch(branch_id,false)
  and (
    cashier_id = (select auth.uid())
    or store_id in (select private.manager_store_ids())
  )
);

alter policy cashier_shifts_select_scope on public.cashier_shifts
using (
  store_id in (select private.member_store_ids())
  and private.user_can_access_branch(branch_id,false)
  and (
    cashier_id = (select auth.uid())
    or store_id in (select private.manager_store_ids())
  )
);

alter policy sale_returns_select_scope on public.sale_returns
using (
  store_id in (select private.member_store_ids())
  and private.user_can_access_branch(branch_id,false)
  and (
    requested_by = (select auth.uid())
    or exists (
      select 1 from public.sales s
      where s.id = sale_returns.sale_id and s.cashier_id = (select auth.uid())
    )
    or store_id in (select private.manager_store_ids())
  )
);
