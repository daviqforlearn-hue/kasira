create or replace function private.resolve_product_serial_warranty_internal(p_serial_id uuid,p_outcome text)
returns void language plpgsql security definer set search_path=''
as $$
declare v_serial public.product_serials%rowtype; v_branch uuid;
begin
 if auth.uid() is null then raise exception 'Sesi tidak valid' using errcode='28000'; end if;
 if p_outcome not in ('returned','lost') then raise exception 'Status penyelesaian garansi tidak valid'; end if;
 select * into v_serial from public.product_serials where id=p_serial_id for update;
 if not found then raise exception 'Nomor seri tidak ditemukan'; end if;
 if not private.user_can_access_branch(v_serial.branch_id,true) then raise exception 'Tidak memiliki akses ke cabang serial ini' using errcode='42501'; end if;
 if v_serial.status<>'warranty' then raise exception 'Nomor seri tidak sedang dalam proses garansi/perbaikan'; end if;
 if p_outcome='returned' then
  perform public.adjust_stock(v_serial.store_id,v_serial.product_id,1,'Unit selesai perbaikan garansi: '||v_serial.serial_number);
 end if;
 update public.product_serials set status=p_outcome where id=p_serial_id;
end;
$$;
revoke all on function private.resolve_product_serial_warranty_internal(uuid,text) from public,anon,authenticated;
grant execute on function private.resolve_product_serial_warranty_internal(uuid,text) to authenticated;
create or replace function public.resolve_product_serial_warranty(p_serial_id uuid,p_outcome text)
returns void language sql security invoker set search_path=''
as $$ select private.resolve_product_serial_warranty_internal(p_serial_id,p_outcome); $$;
revoke all on function public.resolve_product_serial_warranty(uuid,text) from public,anon;
grant execute on function public.resolve_product_serial_warranty(uuid,text) to authenticated;
revoke update on table public.product_serials from authenticated;