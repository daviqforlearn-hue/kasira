-- Offline conflicts can be rebound to a replacement open shift for the same cashier and branch.
create or replace function private.reassign_offline_sale_shift_internal(p_offline_sale_id uuid,p_new_shift_id uuid)
returns void language plpgsql security definer set search_path=''
as $$
declare v_offline public.offline_sales%rowtype; v_shift public.cashier_shifts%rowtype;
begin
 if auth.uid() is null then raise exception 'Sesi tidak valid' using errcode='28000'; end if;
 select * into v_offline from public.offline_sales where id=p_offline_sale_id for update;
 if not found or not private.user_can_access_branch(v_offline.branch_id,true) then raise exception 'Transaksi tidak ditemukan atau akses ditolak' using errcode='42501'; end if;
 if v_offline.status not in('conflict','failed') then raise exception 'Hanya transaksi yang perlu pemeriksaan yang dapat dipindahkan'; end if;
 select * into v_shift from public.cashier_shifts where id=p_new_shift_id and store_id=v_offline.store_id
  and branch_id=v_offline.branch_id and cashier_id=v_offline.cashier_id and status='open';
 if not found then raise exception 'Shift pengganti harus aktif, pada cabang yang sama, dan milik kasir yang sama'; end if;
 update public.offline_sales set shift_id=p_new_shift_id,updated_at=now(),
  resolution_note=left(concat_ws(' · ',nullif(resolution_note,''),'Shift pengganti dipilih oleh pengelola'),500)
 where id=p_offline_sale_id;
end; $$;
revoke all on function private.reassign_offline_sale_shift_internal(uuid,uuid) from public,anon;
grant execute on function private.reassign_offline_sale_shift_internal(uuid,uuid) to authenticated;
create function public.reassign_offline_sale_shift(p_offline_sale_id uuid,p_new_shift_id uuid)
returns void language sql security invoker set search_path=''
as $$ select private.reassign_offline_sale_shift_internal(p_offline_sale_id,p_new_shift_id); $$;
revoke all on function public.reassign_offline_sale_shift(uuid,uuid) from public,anon;
grant execute on function public.reassign_offline_sale_shift(uuid,uuid) to authenticated;

do $guard$
declare d text; old text;
begin
 select pg_get_functiondef('public.close_cashier_shift(uuid,numeric,text)'::regprocedure) into d;
 old:='  update public.cashier_shifts';
 if position(old in d)=0 then raise exception 'close shift update anchor missing'; end if;
 d:=replace(d,old,
 '  if exists(select 1 from public.offline_sales o where o.shift_id=p_shift_id and o.status in (''queued'',''syncing'',''conflict'',''failed'')) then raise exception ''Selesaikan atau tolak transaksi offline yang belum tersinkron sebelum menutup shift''; end if;'||chr(10)||old);
 execute d;
end $guard$;
