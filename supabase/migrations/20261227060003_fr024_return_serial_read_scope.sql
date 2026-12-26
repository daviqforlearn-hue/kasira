alter table public.sale_return_serials enable row level security;
drop policy if exists sale_return_serials_branch_read on public.sale_return_serials;
create policy sale_return_serials_branch_read on public.sale_return_serials
for select to authenticated
using (
 exists (
  select 1
  from public.sale_return_items ri
  join public.sale_returns r on r.id=ri.sale_return_id
  where ri.id=sale_return_serials.sale_return_item_id
    and r.store_id in (select private.member_store_ids())
    and private.user_can_access_branch(r.branch_id,false)
 )
);
grant select on table public.sale_return_serials to authenticated;
revoke insert,update,delete on table public.sale_return_serials from public,anon,authenticated;