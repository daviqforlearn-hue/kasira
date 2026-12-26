-- Staging regression test for foreign-key index coverage on rental/promotion tables.
do $$
declare
  v record;
begin
  for v in
    select * from (values
      ('promotion_events','created_by'),
      ('rental_bookings','created_by'),
      ('rental_maintenance','created_by'),
      ('rental_maintenance','store_id'),
      ('rental_payments','recorded_by'),
      ('rental_payments','store_id'),
      ('rental_refunds','recorded_by'),
      ('rental_refunds','store_id')
    ) as expected(table_name,column_name)
  loop
    if not exists (
      select 1
      from pg_class t
      join pg_namespace n on n.oid=t.relnamespace
      join pg_attribute a on a.attrelid=t.oid and a.attname=v.column_name and not a.attisdropped
      join pg_index ix on ix.indrelid=t.oid and ix.indisvalid and ix.indisready
      where n.nspname='public' and t.relname=v.table_name
        and ix.indkey::int2[] @> array[a.attnum]::int2[]
    ) then
      raise exception 'Missing FK covering index: public.%(%)',v.table_name,v.column_name;
    end if;
  end loop;
end;
$$;
