drop policy if exists notifications_select_own on public.notifications;
create policy notifications_select_own on public.notifications
for select to authenticated
using (
 recipient_id=(select auth.uid())
 and (
  store_id in (select private.member_store_ids())
  or exists(select 1 from public.stores s where s.id=notifications.store_id and s.owner_id=(select auth.uid()))
 )
);
drop policy if exists notifications_update_own on public.notifications;
create policy notifications_update_own on public.notifications
for update to authenticated
using (
 recipient_id=(select auth.uid())
 and (
  store_id in (select private.member_store_ids())
  or exists(select 1 from public.stores s where s.id=notifications.store_id and s.owner_id=(select auth.uid()))
 )
)
with check (
 recipient_id=(select auth.uid())
 and (
  store_id in (select private.member_store_ids())
  or exists(select 1 from public.stores s where s.id=notifications.store_id and s.owner_id=(select auth.uid()))
 )
);