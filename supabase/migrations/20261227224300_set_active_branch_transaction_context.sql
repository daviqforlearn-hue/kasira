-- Keep the selected branch consistent inside the current transaction and later requests.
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
 perform set_config('app.branch_id',p_branch_id::text,true);
end;
$function$;
