create or replace function public.request_cancel(p_sale uuid, p_alasan text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_alasan text := btrim(coalesce(p_alasan, ''));
  v_store uuid;
  v_status text;
  v_shift uuid;
  v_cashier uuid;
begin
  if auth.uid() is null then
    raise exception 'Sesi tidak valid' using errcode = '28000';
  end if;
  if v_alasan = '' or length(v_alasan) > 250 then
    raise exception 'Alasan pembatalan wajib diisi (maksimal 250 karakter)';
  end if;

  select store_id,status,shift_id,cashier_id
    into v_store,v_status,v_shift,v_cashier
  from public.sales
  where id=p_sale
  for update;

  if not found or v_status <> 'selesai'
     or v_store not in (select private.member_store_ids())
     or (v_cashier is distinct from auth.uid()
         and v_store not in (select private.manager_store_ids())) then
    raise exception 'Transaksi tidak bisa dibatalkan' using errcode = '42501';
  end if;

  perform 1
  from public.cashier_shifts
  where id=v_shift and status='open'
  for update;
  if not found then
    raise exception 'Shift sudah ditutup atau tidak ditemukan';
  end if;

  update public.sales
  set status='menunggu_batal',alasan_batal=v_alasan
  where id=p_sale and status='selesai';
  if not found then raise exception 'Status transaksi berubah; muat ulang halaman'; end if;
end;
$$;
