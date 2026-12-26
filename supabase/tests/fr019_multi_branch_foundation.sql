begin;
do $$
begin
 if not exists(select 1 from pg_trigger where tgname='stores_create_primary_branch' and not tgisinternal) then raise exception 'new store branch trigger missing'; end if;
 if not exists(select 1 from pg_trigger where tgname='store_members_assign_primary_branch' and not tgisinternal) then raise exception 'new member branch trigger missing'; end if;
end $$;
rollback;