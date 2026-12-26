-- Ensure offline reconciliation never silently sells at a changed total; allow manager resolution of all reviewable failures.
do $$
declare v_def text; v_anchor text;
begin
 select pg_get_functiondef('public.sync_offline_cash_sale(uuid,uuid,uuid,jsonb,numeric,uuid,jsonb,timestamptz)'::regprocedure) into v_def;
 v_anchor:='v_sale:=public.create_sale(p_items,p_paid,''tunai'',v_store,p_idempotency_key,p_customer_id);';
 if position(v_anchor in v_def)=0 then raise exception 'offline sale call anchor changed'; end if;
 v_def:=replace(v_def,v_anchor,v_anchor || chr(10) ||
 '  if (select total from public.sales where id=v_sale) <> coalesce((p_snapshot->>''total'')::numeric,-1) then raise exception ''Total transaksi berubah sejak transaksi offline dibuat; perlu pemeriksaan admin.''; end if;');
 v_def:=replace(v_def,'v_reason ilike ''%stok%'' or v_reason ilike ''%shift%''','v_reason ilike ''%stok%'' or v_reason ilike ''%shift%'' or v_reason ilike ''%berubah%''');
 execute v_def;

 select pg_get_functiondef('public.resolve_offline_sale_conflict(uuid,text,text)'::regprocedure) into v_def;
 v_anchor:='if v_row.status<>''conflict'' then';
 if position(v_anchor in v_def)=0 then raise exception 'offline conflict resolution anchor changed'; end if;
 v_def:=replace(v_def,v_anchor,'if v_row.status not in (''conflict'',''failed'') then');
 execute v_def;
end $$;
