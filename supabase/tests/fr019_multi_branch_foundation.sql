begin;
do $$
begin
 if position('user_can_access_branch(v_branch' in pg_get_functiondef('public.create_receipt_share_atomic(uuid,uuid,uuid,text,timestamp with time zone)'::regprocedure))=0 then raise exception 'receipt share branch authorization missing'; end if;
 if position('user_can_access_branch(v_branch' in pg_get_functiondef('public.record_receipt_print(uuid)'::regprocedure))=0 then raise exception 'receipt print branch authorization missing'; end if;
end $$;
rollback;