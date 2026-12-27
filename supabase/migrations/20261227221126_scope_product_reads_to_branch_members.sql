-- Enforce branch membership on product and category reads.
-- Store-level membership alone must not expose inventory in branches a cashier is not assigned to.
drop policy if exists "produk: anggota baca" on public.products;
create policy products_branch_member_read
on public.products for select to authenticated
using (
  store_id in (select private.manager_store_ids())
  or private.user_can_access_branch(branch_id,false)
);

drop policy if exists "category members read" on public.product_categories;
create policy categories_branch_member_read
on public.product_categories for select to authenticated
using (
  store_id in (select private.manager_store_ids())
  or private.user_can_access_branch(branch_id,false)
);
