-- Receipt sharing/printing is also bound to the source sale's branch.
do $$
declare d text; old text;
begin
 select pg_get_functiondef('public.create_receipt_share_atomic(uuid,uuid,uuid,text,timestamp with time zone)'::regprocedure) into d;
 d:=replace(d,'  v_active_count integer;','  v_active_count integer;'||chr(10)||'  v_branch uuid;');
 old:='  if p_store_id is null';
 d:=replace(d,old,'  if auth.uid() is null or p_created_by is distinct from auth.uid() then raise exception ''Sesi tidak valid'' using errcode=''42501''; end if;'||chr(10)||old);
 old:='  if not found then'||chr(10)||'    raise exception ''Sale not found or not paid'';';
 if position(old in d)=0 then raise exception 'receipt share sale lookup anchor missing'; end if;
 d:=replace(d,old,'  if not found then'||chr(10)||'    raise exception ''Sale not found or not paid'';'||chr(10)||'  end if;'||chr(10)||'  select branch_id into v_branch from public.sales where id=p_sale_id;'||chr(10)||'  if not private.user_can_access_branch(v_branch,false) then raise exception ''Branch access denied'' using errcode=''42501''; end if;'||chr(10)||'  perform set_config(''app.branch_id'',v_branch::text,true);'||chr(10)||'  if false then'||chr(10)||'    raise exception ''unreachable'';');
 -- The replacement above preserves the original closing END IF but makes it unreachable; remove the guard cleanly.
 d:=replace(d,'  if false then'||chr(10)||'    raise exception ''unreachable'';'||chr(10)||'  end if;'||chr(10),'');
 execute d;

 select pg_get_functiondef('public.record_receipt_print(uuid)'::regprocedure) into d;
 d:=replace(d,'  v_count integer;','  v_count integer;'||chr(10)||'  v_branch uuid;');
 old:='  update public.sales';
 d:=replace(d,old,'  if auth.uid() is null then raise exception ''Sesi tidak valid'' using errcode=''28000''; end if;'||chr(10)||
 '  select branch_id into v_branch from public.sales where id=p_sale_id;'||chr(10)||
 '  if v_branch is null or not private.user_can_access_branch(v_branch,false) then raise exception ''Transaksi tidak ditemukan atau akses ditolak'' using errcode=''42501''; end if;'||chr(10)||old);
 execute d;
end $$;
