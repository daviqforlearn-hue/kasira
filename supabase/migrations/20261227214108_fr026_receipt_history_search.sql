-- Receipt-history lookup by the displayed short receipt number.
-- SECURITY INVOKER keeps the caller's existing sales RLS and branch membership in force.
create or replace function public.search_sale_history(
  p_store_id uuid,
  p_branch_id uuid,
  p_receipt_prefix text default null,
  p_status text default null,
  p_from timestamptz default null,
  p_to timestamptz default null,
  p_limit integer default 100,
  p_offset integer default 0
)
returns table(sale_id uuid)
language sql
stable
security invoker
set search_path = ''
as $$
  select s.id
  from public.sales s
  where auth.uid() is not null
    and s.store_id = p_store_id
    and s.branch_id = p_branch_id
    and (
      p_receipt_prefix is null
      or left(upper(replace(s.id::text, '-', '')), 8) like upper(p_receipt_prefix) || '%'
    )
    and (p_status is null or s.status = p_status)
    and (p_from is null or s.created_at >= p_from)
    and (p_to is null or s.created_at < p_to)
  order by s.created_at desc, s.id desc
  limit greatest(1, least(coalesce(p_limit, 100), 200))
  offset greatest(coalesce(p_offset, 0), 0);
$$;

revoke all on function public.search_sale_history(uuid,uuid,text,text,timestamptz,timestamptz,integer,integer) from public, anon;
grant execute on function public.search_sale_history(uuid,uuid,text,text,timestamptz,timestamptz,integer,integer) to authenticated;
