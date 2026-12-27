-- SRS exception: a cashier can look up one exact receipt by its displayed code for a return.
-- Lookup is restricted to one receipt in an active branch the caller is assigned to.
create or replace function public.lookup_receipt_for_return(
  p_store_id uuid,
  p_branch_id uuid,
  p_receipt_prefix text
)
returns table(sale_id uuid)
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_count integer;
begin
  if auth.uid() is null then
    raise exception 'Sesi tidak valid' using errcode = '28000';
  end if;
  if p_receipt_prefix is null or p_receipt_prefix !~* '^[0-9a-f]{8}$' then
    raise exception 'Masukkan 8 karakter nomor struk yang valid';
  end if;
  if p_store_id is null
     or p_store_id not in (select private.member_store_ids())
     or not private.user_can_access_branch(p_branch_id,false)
     or not exists (
       select 1 from public.store_branches b
       where b.id=p_branch_id and b.store_id=p_store_id and b.active=true
     ) then
    raise exception 'Cabang tidak ditemukan atau akses ditolak' using errcode = '42501';
  end if;

  select count(*) into v_count
  from public.sales s
  where s.store_id=p_store_id and s.branch_id=p_branch_id
    and s.status='selesai'
    and left(upper(replace(s.id::text,'-','')),8)=upper(p_receipt_prefix);
  if v_count > 1 then
    raise exception 'Nomor struk tidak unik. Minta admin mencari transaksi ini.';
  end if;
  if v_count = 0 then return; end if;

  return query
    select s.id
    from public.sales s
    where s.store_id=p_store_id and s.branch_id=p_branch_id
      and s.status='selesai'
      and left(upper(replace(s.id::text,'-','')),8)=upper(p_receipt_prefix)
    limit 1;
end;
$function$;

revoke all on function public.lookup_receipt_for_return(uuid,uuid,text) from public,anon;
grant execute on function public.lookup_receipt_for_return(uuid,uuid,text) to authenticated;


-- Cashiers may request a return against that branch's receipt; a manager still must approve it.
CREATE OR REPLACE FUNCTION public.request_sale_return(p_sale_id uuid, p_items jsonb, p_reason text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_sale public.sales%rowtype;
  v_sale_item public.sale_items%rowtype;
  v_shift public.cashier_shifts%rowtype;
  v_return_id uuid;
  v_entry jsonb;
  v_item_id uuid;
  v_qty integer;
  v_condition text;
  v_already_returned integer;
  v_previous_refund numeric(14,2) := 0;
  v_previous_paid_refund numeric(14,2) := 0;
  v_remaining_qty integer := 0;
  v_base numeric(14,2) := 0;
  v_line_target numeric(14,2) := 0;
  v_other_allocations numeric(14,2) := 0;
  v_return_line_amount numeric(14,2) := 0;
  v_return_line_base numeric(14,2) := 0;
  v_last_item_id uuid;
  v_total numeric(14,2) := 0;
  v_count integer;
  v_distinct integer;
begin
  if auth.uid() is null then
    raise exception 'Sesi tidak valid' using errcode = '28000';
  end if;
  if p_reason is null or length(btrim(p_reason)) = 0 or length(btrim(p_reason)) > 250 then
    raise exception 'Alasan retur wajib diisi (maksimal 250 karakter)';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) < 1 or jsonb_array_length(p_items) > 100 then
    raise exception 'Daftar barang retur tidak valid';
  end if;
  select count(*), count(distinct value->>'sale_item_id')
    into v_count, v_distinct
  from jsonb_array_elements(p_items);
  if v_count <> v_distinct then
    raise exception 'Barang yang sama tidak boleh dikirim dua kali dalam satu pengajuan';
  end if;

  select * into v_sale from public.sales where id=p_sale_id for update;
  if not found or v_sale.status <> 'selesai'
     or v_sale.store_id not in (select private.member_store_ids())
     or not private.user_can_access_branch(v_sale.branch_id,false)
 then
    raise exception 'Transaksi tidak ditemukan atau tidak dapat diretur' using errcode = '42501';
  end if;

  perform set_config('app.branch_id',v_sale.branch_id::text,true);
  select * into v_shift
  from public.cashier_shifts
  where id=v_sale.shift_id and store_id=v_sale.store_id and status='open'
  for update;
  if not found then
    raise exception 'Retur harus diproses saat shift transaksi masih terbuka';
  end if;

  insert into public.sale_returns(
    store_id,sale_id,shift_id,requested_by,reason,refund_method,refund_amount
  ) values (
    v_sale.store_id,v_sale.id,v_shift.id,auth.uid(),btrim(p_reason),v_sale.method,0
  ) returning id into v_return_id;

  for v_entry in select value from jsonb_array_elements(p_items)
  loop
    if jsonb_typeof(v_entry) <> 'object'
       or coalesce(v_entry->>'sale_item_id','') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
       or coalesce(v_entry->>'quantity','') !~ '^[1-9][0-9]*$' then
      raise exception 'Detail barang retur tidak valid';
    end if;
    v_item_id := (v_entry->>'sale_item_id')::uuid;
    v_qty := (v_entry->>'quantity')::integer;
    v_condition := v_entry->>'condition';
    if v_qty > 1000000 or v_condition not in ('layak_jual','rusak') then
      raise exception 'Jumlah atau kondisi barang retur tidak valid';
    end if;

    select * into v_sale_item
    from public.sale_items
    where id=v_item_id and sale_id=v_sale.id
    for update;
    if not found then
      raise exception 'Barang tidak termasuk dalam transaksi ini';
    end if;
    if v_condition='layak_jual' and v_sale_item.product_id is null then
      raise exception 'Produk sudah dihapus; tandai barang sebagai rusak agar stok tidak salah';
    end if;

    select coalesce(sum(ri.quantity),0)::integer,
           coalesce(sum(ri.subtotal),0)::numeric(14,2),
           coalesce(sum(ri.refund_amount),0)::numeric(14,2)
      into v_already_returned, v_previous_refund, v_previous_paid_refund
    from public.sale_return_items ri
    join public.sale_returns r on r.id=ri.sale_return_id
    where ri.sale_item_id=v_sale_item.id
      and r.status in ('menunggu','disetujui');
    if v_already_returned + v_qty > v_sale_item.qty then
      raise exception 'Jumlah retur melebihi jumlah yang dibeli untuk barang %',v_sale_item.name;
    end if;

    -- Allocate the actual paid amount (member discount, tax and rounding included)
    -- across sale lines. The final line absorbs cent-level allocation differences.
    v_base := v_sale.subtotal - v_sale.discount_amount;
    select id into v_last_item_id
    from public.sale_items
    where sale_id=v_sale.id
    order by id desc
    limit 1;

    if v_base <= 0 then
      v_line_target := 0;
    elsif v_sale_item.id = v_last_item_id then
      select coalesce(sum(
        si.line_total + round(si.line_total / v_base * (v_sale.tax_amount + v_sale.rounding_adjustment), 2)
      ),0)::numeric(14,2)
      into v_other_allocations
      from public.sale_items si
      where si.sale_id=v_sale.id and si.id <> v_sale_item.id;
      v_line_target := v_sale.total - v_other_allocations;
    else
      v_line_target := v_sale_item.line_total
        + round(v_sale_item.line_total / v_base * (v_sale.tax_amount + v_sale.rounding_adjustment), 2);
    end if;

    v_remaining_qty := v_sale_item.qty - v_already_returned;
    if v_qty = v_remaining_qty then
      v_return_line_base := v_sale_item.line_total - v_previous_refund;
      v_return_line_amount := v_line_target - v_previous_paid_refund;
    else
      v_return_line_base := round(v_sale_item.line_total * v_qty / v_sale_item.qty, 2);
      v_return_line_amount := round(v_line_target * v_qty / v_sale_item.qty, 2);
    end if;
    if v_return_line_base < 0 or v_return_line_amount < 0 then
      raise exception 'Nilai pengembalian barang tidak valid';
    end if;

    insert into public.sale_return_items(
      sale_return_id,sale_item_id,product_id,product_name,quantity,condition,unit_price,subtotal,refund_amount
    ) values (
      v_return_id,v_sale_item.id,v_sale_item.product_id,v_sale_item.name,
      v_qty,v_condition,round(v_return_line_base / v_qty, 2),v_return_line_base,v_return_line_amount
    );
    v_total := v_total + v_return_line_amount;
  end loop;

  update public.sale_returns set refund_amount=v_total where id=v_return_id;
  return v_return_id;
end;
$function$
;