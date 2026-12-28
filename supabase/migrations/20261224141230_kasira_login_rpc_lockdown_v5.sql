-- Kasira v5: RPC login hanya dapat dipanggil server menggunakan service_role.
-- Terapkan SETELAH aplikasi versi baru (Server Action adminClient) aktif di production.

revoke all on function public.login_blocked(text) from public, anon, authenticated;
revoke all on function public.login_failed(text) from public, anon, authenticated;
revoke all on function public.login_succeeded(text) from public, anon, authenticated;

grant execute on function public.login_blocked(text) to service_role;
grant execute on function public.login_failed(text) to service_role;
grant execute on function public.login_succeeded(text) to service_role;
