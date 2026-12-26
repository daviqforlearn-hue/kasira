do $guard$
declare d text; old text;
begin
 select pg_get_functiondef('private.create_inventory_transfer_internal(uuid,uuid,integer,text)'::regprocedure) into d;
 old:='if v_src.id is null or v_dst.id is null or v_src.store_id<>v_dst.store_id or v_src.branch_id=v_dst.branch_id';
 if position(old in d)=0 then raise exception 'transfer source branch guard anchor missing'; end if;
 d:=replace(d,old,'if v_src.id is null or v_dst.id is null or v_src.store_id<>v_dst.store_id or v_src.branch_id<>private.current_branch_id(v_src.store_id) or v_src.branch_id=v_dst.branch_id');
 execute d;
end $guard$;
