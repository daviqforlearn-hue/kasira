-- Prevent granting branch access to accounts that are not active members of the tenant.
create or replace function private.validate_branch_member_tenant()
returns trigger language plpgsql security definer set search_path=''
as $$
begin
 if not exists(select 1 from public.store_members m where m.store_id=new.store_id and m.user_id=new.user_id and m.active) then
  raise exception 'Anggota harus terdaftar aktif pada usaha yang sama' using errcode='23514';
 end if;
 return new;
end; $$;
revoke all on function private.validate_branch_member_tenant() from public,anon,authenticated;
drop trigger if exists branch_members_validate_tenant on public.branch_members;
create trigger branch_members_validate_tenant before insert or update of branch_id,store_id,user_id,active
on public.branch_members for each row execute function private.validate_branch_member_tenant();

create or replace function private.deactivate_branch_members_after_store_member_delete()
returns trigger language plpgsql security definer set search_path=''
as $$
begin
 update public.branch_members set active=false where store_id=old.store_id and user_id=old.user_id;
 return old;
end; $$;
revoke all on function private.deactivate_branch_members_after_store_member_delete() from public,anon,authenticated;
drop trigger if exists store_members_deactivate_branch_access on public.store_members;
create trigger store_members_deactivate_branch_access after delete on public.store_members
for each row execute function private.deactivate_branch_members_after_store_member_delete();
