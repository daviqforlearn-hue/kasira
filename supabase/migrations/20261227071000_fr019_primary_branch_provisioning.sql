-- Ensure every future store and staff member is attached to its primary branch.
create or replace function private.create_primary_branch_for_store()
returns trigger language plpgsql security definer set search_path=''
as $$
begin
 insert into public.store_branches(store_id,code,name,is_primary)
 values(new.id,'PUSAT','Cabang Utama',true)
 on conflict(store_id,code) do nothing;
 return new;
end; $$;
revoke all on function private.create_primary_branch_for_store() from public,anon,authenticated;
drop trigger if exists stores_create_primary_branch on public.stores;
create trigger stores_create_primary_branch after insert on public.stores
for each row execute function private.create_primary_branch_for_store();

create or replace function private.assign_new_store_member_to_primary_branch()
returns trigger language plpgsql security definer set search_path=''
as $$
declare v_branch uuid;
begin
 select id into v_branch from public.store_branches where store_id=new.store_id and is_primary and active;
 if v_branch is not null then
  insert into public.branch_members(branch_id,store_id,user_id,role,active)
  values(v_branch,new.store_id,new.user_id,new.role,new.active)
  on conflict(branch_id,user_id) do update set role=excluded.role,active=excluded.active;
 end if;
 return new;
end; $$;
revoke all on function private.assign_new_store_member_to_primary_branch() from public,anon,authenticated;
drop trigger if exists store_members_assign_primary_branch on public.store_members;
create trigger store_members_assign_primary_branch after insert or update of role,active on public.store_members
for each row execute function private.assign_new_store_member_to_primary_branch();

-- Preserve branch preference for existing members and backfill the default branch for stores
-- created before this trigger was installed.
insert into public.store_branches(store_id,code,name,is_primary)
select s.id,'PUSAT','Cabang Utama',true from public.stores s
where not exists(select 1 from public.store_branches b where b.store_id=s.id);
insert into public.branch_members(branch_id,store_id,user_id,role,active)
select b.id,m.store_id,m.user_id,m.role,m.active from public.store_branches b
join public.store_members m on m.store_id=b.store_id where b.is_primary
on conflict(branch_id,user_id) do update set role=excluded.role,active=excluded.active;
