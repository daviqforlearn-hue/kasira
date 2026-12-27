-- Global store admins may select and operate on any active branch in their store.
create or replace function private.current_branch_id(p_store_id uuid)
returns uuid
language plpgsql
stable
security definer
set search_path=''
as $function$
declare v_branch uuid; v_requested text;
begin
 v_requested:=current_setting('app.branch_id',true);
 if coalesce(v_requested,'')<>'' then
  begin v_branch:=v_requested::uuid; exception when invalid_text_representation then v_branch:=null; end;
  if v_branch is not null
     and exists(select 1 from public.store_branches b where b.id=v_branch and b.store_id=p_store_id and b.active)
     and (
       auth.uid() is null
       or private.user_can_access_branch(v_branch,false)
       or p_store_id in (select private.manager_store_ids())
     ) then return v_branch; end if;
 end if;
 select p.branch_id into v_branch
 from public.user_branch_preferences p
 join public.store_branches b on b.id=p.branch_id and b.store_id=p.store_id and b.active
 where p.user_id=(select auth.uid()) and p.store_id=p_store_id
   and (
     private.user_can_access_branch(p.branch_id,false)
     or p_store_id in (select private.manager_store_ids())
   );
 if v_branch is not null then return v_branch; end if;
 select b.id into v_branch from public.store_branches b
 where b.store_id=p_store_id and b.is_primary and b.active;
 return v_branch;
end;
$function$;
