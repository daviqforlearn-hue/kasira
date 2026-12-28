CREATE OR REPLACE FUNCTION public.resolve_sale_return(p_return_id uuid, p_approve boolean, p_refund_confirmed boolean DEFAULT false)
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
  if auth.uid() is null or p_approve is null or p_refund_confirmed is null then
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
    if v_return.refund_method <> 'tunai' and p_refund_confirmed is not true then
      raise exception 'Konfirmasi bahwa dana non-tunai sudah dikembalikan sebelum menyetujui retur';
    end if;

    for v_item in
      select * from public.sale_return_items
      where sale_return_id=v_return.id
      order by product_id nulls last, id
    loop
      v_before := 0;
      v_after := 0;
      v_restock := false;
      if v_item.condition='layak_jual' then
        if v_item.product_id is null then
          raise exception 'Produk sudah dihapus; tolak pengajuan ini dan ajukan ulang sebagai barang rusak';
        end if;
        select * into v_product from public.products
        where id=v_item.product_id and store_id=v_return.store_id for update;
        if not found then
          raise exception 'Produk tidak ditemukan; retur layak jual belum dapat disetujui';
        end if;
        v_before := v_product.stock;
        if v_before > 2147483647-v_item.quantity then
          raise exception 'Stok produk melebihi batas maksimum';
        end if;
        v_after := v_before+v_item.quantity;
        update public.products set stock=v_after where id=v_product.id;
        v_restock := true;
      elsif v_item.product_id is not null then
        select * into v_product from public.products
        where id=v_item.product_id and store_id=v_return.store_id for update;
        if found then
          v_before := v_product.stock;
          v_after := v_before;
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
    set status='disetujui',approved_by=auth.uid(),resolved_at=now(),
        refund_confirmed_by=auth.uid(),refund_confirmed_at=now()
    where id=v_return.id;
  else
    update public.sale_returns
    set status='ditolak',approved_by=auth.uid(),resolved_at=now()
    where id=v_return.id;
  end if;
end;
$function$
;
revoke all on function public.resolve_sale_return(uuid,boolean,boolean) from public,anon;
grant execute on function public.resolve_sale_return(uuid,boolean,boolean) to authenticated;
