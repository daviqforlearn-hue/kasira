begin;
do $$
begin
 if not exists(select 1 from information_schema.columns where table_schema='public' and table_name='sales' and column_name='branch_id' and is_nullable='NO') then raise exception 'sales.branch_id missing'; end if;
 if not exists(select 1 from information_schema.columns where table_schema='public' and table_name='products' and column_name='branch_id' and is_nullable='NO') then raise exception 'products.branch_id missing'; end if;
 if not exists(select 1 from pg_policies where schemaname='public' and tablename='products' and policyname='products_branch_scope' and permissive='RESTRICTIVE') then raise exception 'branch RLS missing'; end if;
 if not exists(select 1 from pg_proc where proname='create_store_branch') then raise exception 'branch creation RPC missing'; end if;
 if not exists(select 1 from pg_proc where proname='create_inventory_transfer') then raise exception 'transfer RPC missing'; end if;
 if exists(select 1 from public.products p left join public.store_branches b on b.id=p.branch_id and b.store_id=p.store_id where b.id is null) then raise exception 'orphan product branch'; end if;
 if exists(select 1 from public.sales p left join public.store_branches b on b.id=p.branch_id and b.store_id=p.store_id where b.id is null) then raise exception 'orphan sale branch'; end if;
end $$;
rollback;