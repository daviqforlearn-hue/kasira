-- Make the existing branch-admin assignment usable in the application while keeping global store admins global.
-- Branch admins can see their assigned branch roster; global admins can see/manage all branches.
drop policy if exists store_branches_member_read on public.store_branches;
create policy store_branches_member_read on public.store_branches for select to authenticated
using (store_id in (select private.manager_store_ids()) or private.user_can_access_branch(id,false));

drop policy if exists branch_members_self_or_manager_read on public.branch_members;
create policy branch_members_self_or_manager_read on public.branch_members for select to authenticated
using (
  user_id=(select auth.uid())
  or store_id in (select private.manager_store_ids())
  or private.user_can_access_branch(branch_id,true)
);
drop policy if exists branch_members_manager_insert on public.branch_members;
create policy branch_members_manager_insert on public.branch_members for insert to authenticated
with check (
  store_id in (select private.manager_store_ids())
  or private.user_can_access_branch(branch_id,true)
);
drop policy if exists branch_members_manager_update on public.branch_members;
create policy branch_members_manager_update on public.branch_members for update to authenticated
using (
  store_id in (select private.manager_store_ids())
  or private.user_can_access_branch(branch_id,true)
)
with check (
  store_id in (select private.manager_store_ids())
  or private.user_can_access_branch(branch_id,true)
);
drop policy if exists branch_members_manager_delete on public.branch_members;
create policy branch_members_manager_delete on public.branch_members for delete to authenticated
using (
  store_id in (select private.manager_store_ids())
  or private.user_can_access_branch(branch_id,true)
);

drop policy if exists "anggota: lihat" on public.store_members;
create policy store_members_self_global_or_branch_read on public.store_members for select to authenticated
using (
  user_id=(select auth.uid())
  or store_id in (select private.manager_store_ids())
  or exists(
    select 1 from public.branch_members bm
    where bm.store_id=store_members.store_id
      and bm.user_id=store_members.user_id
      and bm.active
      and private.user_can_access_branch(bm.branch_id,true)
  )
);

drop policy if exists user_branch_preferences_self on public.user_branch_preferences;
create policy user_branch_preferences_self on public.user_branch_preferences for all to authenticated
using (
  user_id=(select auth.uid())
  and (
    store_id in (select private.manager_store_ids())
    or private.user_can_access_branch(branch_id,false)
  )
)
with check (
  user_id=(select auth.uid())
  and (
    store_id in (select private.manager_store_ids())
    or private.user_can_access_branch(branch_id,false)
  )
);

create or replace function private.set_active_branch_internal(p_branch_id uuid)
returns void
language plpgsql
security definer
set search_path=''
as $function$
declare v_store uuid;
begin
 select store_id into v_store
 from public.store_branches
 where id=p_branch_id and active
   and (private.user_can_access_branch(id,false) or store_id in (select private.manager_store_ids()));
 if v_store is null then raise exception 'Cabang tidak dapat diakses' using errcode='42501'; end if;
 insert into public.user_branch_preferences(user_id,store_id,branch_id,updated_at)
 values(auth.uid(),v_store,p_branch_id,now())
 on conflict(user_id,store_id) do update set branch_id=excluded.branch_id,updated_at=now();
end;
$function$;
