create or replace function public.close_cashier_shift(
  p_shift_id uuid,
  p_closing_cash numeric,
  p_note text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_shift public.cashier_shifts%rowtype;
  v_sales_cash numeric(14,2);
  v_cash_in numeric(14,2);
  v_cash_out numeric(14,2);
  v_expected numeric(14,2);
  v_difference numeric(14,2);
  v_note text := btrim(coalesce(p_note,''));
begin
  if auth.uid() is null then
    raise exception 'Sesi tidak valid' using errcode = '28000';
  end if;
  if p_closing_cash is null or p_closing_cash < 0
     or p_closing_cash::text in ('NaN','Infinity','-Infinity') then
    raise exception 'Kas fisik tidak valid';
  end if;
  if length(v_note) > 250 then
    raise exception 'Keterangan maksimal 250 karakter';
  end if;

  select * into v_shift
  from public.cashier_shifts
  where id = p_shift_id
  for update;

  if not found or v_shift.status <> 'open' then
    raise exception 'Shift tidak ditemukan atau sudah ditutup';
  end if;
  if v_shift.store_id not in (select private.member_store_ids()) then
    raise exception 'Akses shift ditolak' using errcode = '42501';
  end if;
  if v_shift.cashier_id is distinct from auth.uid()
     and v_shift.store_id not in (select private.manager_store_ids()) then
    raise exception 'Kasir hanya dapat menutup shift sendiri' using errcode = '42501';
  end if;

  if exists (
    select 1 from public.sales
    where shift_id = p_shift_id and status = 'menunggu_batal'
  ) then
    raise exception 'Selesaikan pengajuan pembatalan sebelum menutup shift';
  end if;

  -- Canceled cash sales remain part of gross cash sales; their refund is
  -- subtracted once through the matching cash_out movement.
  select coalesce(sum(total),0)::numeric(14,2) into v_sales_cash
  from public.sales
  where shift_id = p_shift_id
    and method = 'tunai'
    and status in ('selesai','dibatalkan');

  select
    coalesce(sum(amount) filter (where movement_type = 'cash_in'),0)::numeric(14,2),
    coalesce(sum(amount) filter (where movement_type = 'cash_out'),0)::numeric(14,2)
  into v_cash_in, v_cash_out
  from public.cashier_shift_movements
  where shift_id = p_shift_id;

  v_expected := v_shift.opening_cash + v_sales_cash + v_cash_in - v_cash_out;
  v_difference := p_closing_cash - v_expected;

  if v_difference <> 0 and v_note = '' then
    return jsonb_build_object(
      'closed', false,
      'needs_note', true,
      'expected_cash', v_expected,
      'difference', v_difference
    );
  end if;

  update public.cashier_shifts
  set status = 'closed',
      closed_at = now(),
      closing_cash = p_closing_cash,
      expected_cash = v_expected,
      difference = v_difference,
      closing_note = v_note
  where id = p_shift_id;

  return jsonb_build_object(
    'closed', true,
    'needs_note', false,
    'expected_cash', v_expected,
    'difference', v_difference
  );
end;
$$;
