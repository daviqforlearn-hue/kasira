-- Assert that every public foreign key has a valid, non-partial btree index
-- whose leading key columns cover all columns in that FK.
do $$
declare
  v_missing record;
  v_count integer:=0;
begin
  for v_missing in
    select c.conrelid::regclass as table_name,c.conname
    from pg_constraint c
    where c.contype='f' and c.connamespace='public'::regnamespace
      and not exists (
        select 1 from pg_index i
        where i.indrelid=c.conrelid
          and i.indisvalid and i.indisready and i.indislive
          and i.indpred is null
          and array(
            select i.indkey[g]
            from generate_series(0,cardinality(c.conkey)-1) g
          ) @> c.conkey
      )
  loop
    v_count:=v_count+1;
    raise notice 'Missing FK covering index: %.%',v_missing.table_name,v_missing.conname;
  end loop;
  if v_count>0 then
    raise exception '% public foreign keys are missing a leading-column covering index',v_count;
  end if;
end;
$$;