drop function public.create_sale(jsonb, numeric, text);

create or replace function public.request_cancel(p_sale uuid, p_alasan text)
returns void
language plpgsql
security definer
set search_path = 'public'
as $$
declare
  v_alasan text := btrim(coalesce(p_alasan, ''));
begin
  if auth.uid() is null then
    raise exception 'Sesi tidak valid' using errcode = '28000';
  end if;
  if v_alasan = '' or length(v_alasan) > 250 then
    raise exception 'Alasan pembatalan wajib diisi (maksimal 250 karakter)';
  end if;

  update public.sales
    set status = 'menunggu_batal', alasan_batal = v_alasan
    where id = p_sale
      and status = 'selesai'
      and store_id in (select private.member_store_ids());
  if not found then
    raise exception 'Transaksi tidak bisa dibatalkan';
  end if;
end;
$$;
