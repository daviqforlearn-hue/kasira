do $migration$
declare v_definition text; v_old text; v_new text;
begin
  v_definition := pg_get_functiondef('public.confirm_pending_sale(uuid,numeric,text,boolean)'::regprocedure);
  v_old := $old$  if not found or v_sale.store_id not in (select private.member_store_ids()) then
    raise exception 'Transaksi tidak ditemukan atau akses ditolak' using errcode = '42501';
  end if;$old$;
  v_new := v_old || E'\n  if not exists (select 1 from public.stores s where s.id=v_sale.store_id and p_method=any(s.payment_methods)) then\n    raise exception ''Metode pembayaran tidak diaktifkan oleh toko'';\n  end if;';
  if position(v_old in v_definition)=0 then raise exception 'Could not locate confirm_pending_sale tenant guard'; end if;
  execute replace(v_definition,v_old,v_new);

  v_definition := pg_get_functiondef('public.create_sale(jsonb,numeric,text,uuid,uuid,uuid)'::regprocedure);
  v_old := $old$  if p_method is null or p_method not in ('tunai', 'transfer', 'qris', 'kartu') then
    raise exception 'Metode pembayaran tidak valid';
  end if;$old$;
  v_new := v_old || E'\n  if not exists (select 1 from public.stores s where s.id=p_store_id and p_method=any(s.payment_methods)) then\n    raise exception ''Metode pembayaran tidak diaktifkan oleh toko'';\n  end if;';
  if position(v_old in v_definition)=0 then raise exception 'Could not locate create_sale payment validation'; end if;
  execute replace(v_definition,v_old,v_new);
end;
$migration$;