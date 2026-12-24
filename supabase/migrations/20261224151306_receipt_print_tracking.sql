alter table public.sales
  add column print_count integer not null default 0 check (print_count >= 0),
  add column last_printed_at timestamptz;

create or replace function public.record_receipt_print(p_sale_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  if p_sale_id is null then raise exception 'Nomor transaksi tidak valid'; end if;
  update public.sales
  set print_count = print_count + 1,
      last_printed_at = now()
  where id = p_sale_id
  returning print_count into v_count;
  if not found then raise exception 'Transaksi tidak ditemukan'; end if;
  return v_count;
end;
$$;

revoke all on function public.record_receipt_print(uuid) from public, anon, authenticated;
grant execute on function public.record_receipt_print(uuid) to service_role;
