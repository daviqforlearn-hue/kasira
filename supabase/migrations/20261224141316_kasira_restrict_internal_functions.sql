-- Keep trigger-only functions inaccessible through the Data API.
revoke all on function public.handle_new_user() from public, anon, authenticated;
revoke all on function public.record_product_opening_stock() from public, anon, authenticated;

-- Cancellation RPCs are callable only by signed-in users; each function
-- validates the caller's store membership and manager role internally.
revoke all on function public.request_cancel(uuid, text) from public, anon, authenticated;
grant execute on function public.request_cancel(uuid, text) to authenticated;
revoke all on function public.resolve_cancel(uuid, boolean) from public, anon, authenticated;
grant execute on function public.resolve_cancel(uuid, boolean) to authenticated;
