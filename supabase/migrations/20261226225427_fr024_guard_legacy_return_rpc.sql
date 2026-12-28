-- Preserve return eligibility for sales created before a product enabled serial tracking.
create or replace function private.request_sale_return_with_serials_internal(p_sale_id uuid,p_items jsonb,p_reason text)
returns uuid language plpgsql security definer set search_path=''
as $$
declare
 v_return_id uuid; v_entry jsonb; v_sale_item public.sale_items%rowtype; v_return_item uuid;
 v_ids uuid[]; v_count integer; v_distinct integer; v_requires_serials boolean;
begin
 if auth.uid() is null then raise exception 'Sesi tidak valid' using errcode='28000'; end if;
 perform set_config('app.serial_return_request','on',true);
 v_return_id:=public.request_sale_return(p_sale_id,p_items,p_reason);
 for v_entry in select value from jsonb_array_elements(p_items) loop
  select * into v_sale_item from public.sale_items where id=(v_entry->>'sale_item_id')::uuid and sale_id=p_sale_id;
  if not found then raise exception 'Barang retur tidak ditemukan'; end if;
  select exists(select 1 from public.product_serials ps where ps.sale_item_id=v_sale_item.id) into v_requires_serials;
  select id into v_return_item from public.sale_return_items where sale_return_id=v_return_id and sale_item_id=v_sale_item.id;
  if not v_requires_serials then
   if jsonb_typeof(v_entry->'serial_ids')='array' and jsonb_array_length(v_entry->'serial_ids')>0 then raise exception 'Barang ini tidak memiliki serial unit pada transaksi tersebut'; end if;
   continue;
  end if;
  if jsonb_typeof(v_entry->'serial_ids')<>'array' or jsonb_array_length(v_entry->'serial_ids')<>(v_entry->>'quantity')::integer then
   raise exception 'Pilih nomor seri yang benar sesuai jumlah barang retur';
  end if;
  if exists(select 1 from jsonb_array_elements(v_entry->'serial_ids') x(value) where coalesce(x.value#>>'{}','') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') then
   raise exception 'Identitas nomor seri retur tidak valid';
  end if;
  select array_agg((x.value#>>'{}')::uuid),count(*),count(distinct (x.value#>>'{}')::uuid)
   into v_ids,v_count,v_distinct from jsonb_array_elements(v_entry->'serial_ids') x(value);
  if v_count<>v_distinct then raise exception 'Nomor seri yang sama tidak boleh dipilih dua kali'; end if;
  if (select count(*) from public.product_serials ps join public.sales s on s.id=p_sale_id
    where ps.id=any(v_ids) and ps.store_id=s.store_id and ps.branch_id=s.branch_id
     and ps.product_id=v_sale_item.product_id and ps.status='sold' and ps.sale_item_id=v_sale_item.id)<>v_count then
   raise exception 'Nomor seri tidak sesuai dengan barang atau transaksi ini';
  end if;
  insert into public.sale_return_serials(sale_return_item_id,serial_id) select v_return_item,unnest(v_ids);
 end loop;
 return v_return_id;
end; $$;
create or replace function private.guard_serial_return_request()
returns trigger language plpgsql security definer set search_path=''
as $$
begin
 if exists(select 1 from public.product_serials ps where ps.sale_item_id=new.sale_item_id and ps.status='sold')
   and coalesce(current_setting('app.serial_return_request',true),'off')<>'on' then
  raise exception 'Retur produk berserial harus menggunakan alur pemilihan nomor seri';
 end if;
 return new;
end; $$;
revoke all on function private.guard_serial_return_request() from public,anon,authenticated;
drop trigger if exists guard_serial_return_request on public.sale_return_items;
create trigger guard_serial_return_request after insert on public.sale_return_items
for each row execute function private.guard_serial_return_request();
grant execute on function public.request_sale_return(uuid,jsonb,text) to authenticated;
