CREATE OR REPLACE FUNCTION public.confirm_pending_sale(p_sale_id uuid, p_paid numeric, p_method text, p_money_received boolean)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_sale public.sales%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Sesi tidak valid' using errcode = '28000';
  end if;
  if p_money_received is distinct from true then
    raise exception 'Pastikan pembayaran benar-benar sudah diterima';
  end if;
  if p_paid is null or p_paid < 0
     or p_paid::text in ('NaN','Infinity','-Infinity') then
    raise exception 'Nominal pembayaran tidak valid';
  end if;
  if p_method is null or p_method not in ('tunai','transfer','qris','kartu') then
    raise exception 'Metode pembayaran tidak valid';
  end if;

  select * into v_sale
  from public.sales
  where id=p_sale_id
  for update;

  if not found or v_sale.store_id not in (select private.member_store_ids()) then
    raise exception 'Transaksi tidak ditemukan atau akses ditolak' using errcode = '42501';
  end if;
  if v_sale.cashier_id is distinct from auth.uid()
     and v_sale.store_id not in (select private.manager_store_ids()) then
    raise exception 'Akses konfirmasi pembayaran ditolak' using errcode = '42501';
  end if;
  if v_sale.status = 'selesai' and v_sale.paid_at is not null then
    return v_sale.id;
  end if;
  if v_sale.status <> 'menunggu_pembayaran' then
    raise exception 'Transaksi tidak lagi menunggu pembayaran';
  end if;
  if not exists(
    select 1 from public.cashier_shifts
    where id=v_sale.shift_id and status='open'
    for update
  ) then
    raise exception 'Shift sudah ditutup atau tidak ditemukan';
  end if;
  if p_paid < v_sale.total then raise exception 'Nominal pembayaran kurang'; end if;
  if p_method <> 'tunai' and p_paid <> v_sale.total then
    raise exception 'Pembayaran non-tunai harus sama dengan total transaksi';
  end if;

  update public.inventory_movements
  set movement_type='sale',
      note='Penjualan dari transaksi menunggu pembayaran'
  where reference_id=v_sale.id and movement_type='reservation';

  update public.sales
  set status='selesai',
      paid=p_paid,
      change_amount=p_paid-v_sale.total,
      method=p_method,
      paid_at=now()
  where id=v_sale.id;

  return v_sale.id;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.cancel_pending_sale(p_sale_id uuid, p_confirm_no_payment boolean, p_reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_sale public.sales%rowtype;
  v_reason text := btrim(coalesce(p_reason,''));
  it record;
  v_product public.products%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Sesi tidak valid' using errcode = '28000';
  end if;
  if p_confirm_no_payment is distinct from true then
    raise exception 'Kasir harus memastikan uang belum diterima sebelum melepas stok';
  end if;
  if v_reason = '' or length(v_reason) > 250 then
    raise exception 'Alasan pembatalan wajib diisi (maksimal 250 karakter)';
  end if;

  select * into v_sale from public.sales where id=p_sale_id for update;
  if not found or v_sale.store_id not in (select private.member_store_ids()) then
    raise exception 'Transaksi tidak ditemukan atau akses ditolak' using errcode = '42501';
  end if;
  if v_sale.cashier_id is distinct from auth.uid()
     and v_sale.store_id not in (select private.manager_store_ids()) then
    raise exception 'Akses pembatalan transaksi ditolak' using errcode = '42501';
  end if;
  if v_sale.status='dibatalkan' and v_sale.paid_at is null then return; end if;
  if v_sale.status <> 'menunggu_pembayaran' then
    raise exception 'Transaksi tidak lagi menunggu pembayaran';
  end if;
  if not exists(
    select 1 from public.cashier_shifts
    where id=v_sale.shift_id and status='open'
    for update
  ) then
    raise exception 'Shift sudah ditutup atau tidak ditemukan';
  end if;

  for it in
    select product_id,qty from public.sale_items
    where sale_id=v_sale.id and product_id is not null
    order by product_id
  loop
    select * into v_product
    from public.products
    where id=it.product_id and store_id=v_sale.store_id
    for update;
    if found then
      update public.products set stock=stock+it.qty where id=v_product.id;
      insert into public.inventory_movements(
        store_id,product_id,product_name,user_id,movement_type,
        quantity,stock_before,stock_after,reference_id,note
      )
      values(
        v_sale.store_id,v_product.id,v_product.name,auth.uid(),'reservation_release',
        it.qty,v_product.stock,v_product.stock+it.qty,v_sale.id,
        'Stok dilepas setelah transaksi menunggu pembayaran dibatalkan'
      );
    end if;
  end loop;

  update public.sales
  set status='dibatalkan',
      alasan_batal='Menunggu pembayaran dibatalkan: '||v_reason,
      paid=0,
      change_amount=0,
      paid_at=null
  where id=v_sale.id;
end;
$function$
;
