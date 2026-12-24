-- Run with the SQL editor/service role. No data is inserted.
do $fr022$
begin
  if not exists (
    select 1 from pg_class c
    join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public' and c.relname='sale_receipt_shares' and c.relrowsecurity
  ) then raise exception 'Receipt share table must have RLS enabled'; end if;

  if has_table_privilege('anon','public.sale_receipt_shares','select')
     or has_table_privilege('anon','public.sale_receipt_shares','insert')
     or has_table_privilege('authenticated','public.sale_receipt_shares','select')
     or has_table_privilege('authenticated','public.sale_receipt_shares','insert')
     or has_table_privilege('authenticated','public.sale_receipt_shares','update') then
    raise exception 'Receipt share table must not be exposed to anon/authenticated';
  end if;

  if not has_table_privilege('service_role','public.sale_receipt_shares','select')
     or not has_table_privilege('service_role','public.sale_receipt_shares','insert')
     or not has_table_privilege('service_role','public.sale_receipt_shares','update') then
    raise exception 'Service role must manage receipt shares';
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname='public' and tablename='sale_receipt_shares'
      and policyname='service role manages receipt shares'
  ) then raise exception 'Explicit service-role policy is missing'; end if;

  if not exists (
    select 1 from pg_indexes
    where schemaname='public' and tablename='sale_receipt_shares'
      and indexname='sale_receipt_shares_sale_id_idx'
  ) or not exists (
    select 1 from pg_indexes
    where schemaname='public' and tablename='sale_receipt_shares'
      and indexname='sale_receipt_shares_created_by_idx'
  ) then raise exception 'Receipt share foreign key indexes are missing'; end if;
end;
$fr022$;
