-- Global store admins may write branch-owned records across the store; branch admins/cashiers remain scoped.
create or replace function private.assign_current_branch()
returns trigger
language plpgsql
security definer
set search_path=''
as $function$
begin
 if new.branch_id is null then new.branch_id:=private.current_branch_id(new.store_id); end if;
 if new.branch_id is null or not exists(
   select 1 from public.store_branches b
   where b.id=new.branch_id and b.store_id=new.store_id and b.active
 ) then
   raise exception 'Cabang tidak valid' using errcode='42501';
 end if;
 if auth.uid() is not null
   and not (
     private.user_can_access_branch(new.branch_id,false)
     or new.store_id in (select private.manager_store_ids())
   ) then
   raise exception 'Cabang tidak dapat diakses' using errcode='42501';
 end if;
 return new;
end;
$function$;
