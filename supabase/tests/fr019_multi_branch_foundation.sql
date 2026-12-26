begin;
do $$
begin
 if not exists(select 1 from pg_trigger where tgname='branch_members_validate_tenant' and not tgisinternal) then raise exception 'branch tenant membership guard missing'; end if;
 if not exists(select 1 from pg_trigger where tgname='store_members_deactivate_branch_access' and not tgisinternal) then raise exception 'deleted staff membership cleanup missing'; end if;
end $$;
rollback;