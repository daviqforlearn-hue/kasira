-- Activity logs are immutable from client sessions.
-- All application writes use the server-only service-role logger or guarded SECURITY DEFINER workflows.
drop policy if exists "log: anggota tulis" on public.activity_logs;
revoke insert, update, delete, truncate, references, trigger on public.activity_logs from anon, authenticated;
grant select on public.activity_logs to authenticated;
