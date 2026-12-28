
create or replace function public.stocktake_product(
  p_store_id uuid,
  p_product_id uuid,
  p_counted integer,
  p_note text default 'Stok opname'
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_product public.products%rowtype;
  v_delta integer;
  v_note text := btrim(coalesce(p_note,''));
begin
  if auth.uid() is null then
    raise exception 'Sesi tidak valid' using errcode = '28000';
  end if;
  if p_store_id is null or p_product_id is null
     or p_counted is null or p_counted < 0 or p_counted > 1000000000 then
    raise exception 'Jumlah stok fisik tidak valid';
  end if;
  if v_note = '' or length(v_note) > 250 then
    raise exception 'Catatan stok opname wajib diisi (maksimal 250 karakter)';
  end if;
  if p_store_id not in (select private.manager_store_ids()) then
    raise exception 'Hanya pemilik atau admin toko yang dapat melakukan stok opname' using errcode = '42501';
  end if;

  select * into v_product
  from public.products
  where id=p_product_id and store_id=p_store_id
  for update;
  if not found then
    raise exception 'Produk tidak ditemukan di toko ini';
  end if;

  v_delta := p_counted-v_product.stock;
  if v_delta <> 0 then
    update public.products set stock=p_counted where id=v_product.id;
    insert into public.inventory_movements(
      store_id,product_id,product_name,user_id,movement_type,quantity,
      stock_before,stock_after,reference_id,note
    ) values (
      p_store_id,v_product.id,v_product.name,auth.uid(),'adjustment',
      v_delta,v_product.stock,p_counted,null,'Stok opname: '||v_note
    );
  end if;

  return jsonb_build_object(
    'stock_before',v_product.stock,
    'stock_after',p_counted,
    'difference',v_delta,
    'changed',v_delta <> 0
  );
end;
$$;

revoke all on function public.stocktake_product(uuid,uuid,integer,text) from public,anon;
grant execute on function public.stocktake_product(uuid,uuid,integer,text) to authenticated;
