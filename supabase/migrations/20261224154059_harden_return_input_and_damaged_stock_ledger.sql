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
     or (v_sale.cashier_id is distinct from auth.uid()
         and v_sale.store_id not in (select private.manager_store_ids())) then
    raise exception 'Transaksi tidak ditemukan atau tidak dapat diretur' using errcode = '42501';
  end if;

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

    select coalesce(sum(ri.quantity),0)::integer into v_already_returned
    from public.sale_return_items ri
    join public.sale_returns r on r.id=ri.sale_return_id
    where ri.sale_item_id=v_sale_item.id
      and r.status in ('menunggu','disetujui');
    if v_already_returned + v_qty > v_sale_item.qty then
      raise exception 'Jumlah retur melebihi jumlah yang dibeli untuk barang %',v_sale_item.name;
    end if;

    insert into public.sale_return_items(
      sale_return_id,sale_item_id,product_id,product_name,quantity,condition,unit_price,subtotal
    ) values (
      v_return_id,v_sale_item.id,v_sale_item.product_id,v_sale_item.name,
      v_qty,v_condition,v_sale_item.price,v_sale_item.price*v_qty
    );
    v_total := v_total + (v_sale_item.price*v_qty);
  end loop;

  update public.sale_returns set refund_amount=v_total where id=v_return_id;
  return v_return_id;
end;
$function$
;
CREATE OR REPLACE FUNCTION public.resolve_sale_return(p_return_id uuid, p_approve boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_sale_id uuid;
  v_sale public.sales%rowtype;
  v_return public.sale_returns%rowtype;
  v_item record;
  v_product public.products%rowtype;
  v_before integer;
  v_after integer;
  v_restock boolean;
begin
  if auth.uid() is null or p_approve is null then
    raise exception 'Permintaan tidak valid' using errcode = '28000';
  end if;
  select sale_id into v_sale_id from public.sale_returns where id=p_return_id;
  if not found then raise exception 'Pengajuan retur tidak ditemukan'; end if;
  select * into v_sale from public.sales where id=v_sale_id for update;
  if not found or v_sale.status <> 'selesai'
     or v_sale.store_id not in (select private.manager_store_ids()) then
    raise exception 'Hanya pemilik atau admin toko yang dapat memproses retur' using errcode = '42501';
  end if;
  select * into v_return from public.sale_returns where id=p_return_id for update;
  if not found or v_return.status <> 'menunggu' then
    raise exception 'Pengajuan retur sudah diproses atau tidak valid';
  end if;
  perform 1 from public.cashier_shifts
  where id=v_return.shift_id and store_id=v_return.store_id and status='open'
  for update;
  if not found then
    raise exception 'Shift transaksi sudah ditutup; retur belum dapat diproses';
  end if;

  if p_approve then
    for v_item in
      select * from public.sale_return_items
      where sale_return_id=v_return.id
      order by product_id nulls last, id
    loop
      v_before := 0;
      v_after := 0;
      v_restock := false;
      if v_item.product_id is not null then
        select * into v_product from public.products
        where id=v_item.product_id and store_id=v_return.store_id for update;
        if found then
          v_before := v_product.stock;
          v_after := v_before;
          if v_item.condition='layak_jual' then
            if v_before > 2147483647-v_item.quantity then
              raise exception 'Stok produk melebihi batas maksimum';
            end if;
            v_after := v_before+v_item.quantity;
            update public.products set stock=v_after where id=v_product.id;
            v_restock := true;
          end if;
        end if;
      end if;
      insert into public.inventory_movements(
        store_id,product_id,product_name,user_id,movement_type,quantity,
        stock_before,stock_after,reference_id,note
      ) values (
        v_return.store_id,v_item.product_id,v_item.product_name,auth.uid(),
        'sale_return',v_item.quantity,v_before,v_after,v_sale.id,
        case when v_restock
          then 'Retur disetujui; barang layak jual dikembalikan ke stok'
          else 'Retur disetujui; barang rusak atau produk sudah dihapus, tidak ditambahkan ke stok'
        end
      );
    end loop;
    if v_return.refund_method='tunai' and v_return.refund_amount > 0 then
      insert into public.cashier_shift_movements(
        shift_id,store_id,user_id,movement_type,amount,note,reference_sale_id
      ) values (
        v_return.shift_id,v_return.store_id,auth.uid(),'cash_out',
        v_return.refund_amount,'Pengembalian dana retur barang',v_sale.id
      );
    end if;
    update public.sale_returns
    set status='disetujui',approved_by=auth.uid(),resolved_at=now()
    where id=v_return.id;
  else
    update public.sale_returns
    set status='ditolak',approved_by=auth.uid(),resolved_at=now()
    where id=v_return.id;
  end if;
end;
$function$
;

revoke all on function public.request_sale_return(uuid,jsonb,text) from public,anon;
revoke all on function public.resolve_sale_return(uuid,boolean) from public,anon;
grant execute on function public.request_sale_return(uuid,jsonb,text) to authenticated;
grant execute on function public.resolve_sale_return(uuid,boolean) to authenticated;
