create or replace function private.validate_branch_member_tenant()
returns trigger language plpgsql security definer set search_path=''
as $$
begin
 if new.active and not exists(select 1 from public.store_members m where m.store_id=new.store_id and m.user_id=new.user_id and m.active) then
  raise exception 'Anggota harus terdaftar aktif pada usaha yang sama' using errcode='23514';
 end if;
 return new;
end; $$;
revoke all on function private.validate_branch_member_tenant() from public,anon,authenticated;
