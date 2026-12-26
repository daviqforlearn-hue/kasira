-- FR-016 contact form storage and privilege regression.
-- Run against Staging with the SQL editor/service role; all fixture data is rolled back.
begin;
do $test$
declare
  v_id uuid;
  v_rejected boolean := false;
begin
  insert into public.contact_messages(name,email,store_type,message)
  values('Kasira Acceptance','kasira-test@example.invalid','Warung / kelontong','Pesan uji penerimaan formulir kontak.')
  returning id into v_id;
  if not exists(select 1 from public.contact_messages where id=v_id and status='new') then
    raise exception 'Contact message was not stored with initial status';
  end if;

  begin
    insert into public.contact_messages(name,email,store_type,message)
    values('X','not-an-email','Unknown','Too short');
  exception when check_violation then
    v_rejected := true;
  end;
  if not v_rejected then raise exception 'Invalid contact payload was accepted'; end if;

  if has_table_privilege('anon','public.contact_messages','select')
     or has_table_privilege('authenticated','public.contact_messages','select')
     or has_table_privilege('anon','public.contact_messages','insert')
     or has_table_privilege('authenticated','public.contact_messages','insert') then
    raise exception 'Public roles have unexpected contact-message table access';
  end if;
  if not has_table_privilege('service_role','public.contact_messages','insert') then
    raise exception 'Service role cannot store contact messages';
  end if;
end;
$test$;
rollback;
