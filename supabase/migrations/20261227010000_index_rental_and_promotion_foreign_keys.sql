-- Cover foreign keys flagged by the Staging Performance Advisor.
-- These indexes support joins/deletes by referenced auth user and tenant store.
create index if not exists promotion_events_created_by_idx
  on public.promotion_events(created_by);
create index if not exists rental_bookings_created_by_idx
  on public.rental_bookings(created_by);
create index if not exists rental_maintenance_created_by_idx
  on public.rental_maintenance(created_by);
create index if not exists rental_maintenance_store_id_idx
  on public.rental_maintenance(store_id);
create index if not exists rental_payments_recorded_by_idx
  on public.rental_payments(recorded_by);
create index if not exists rental_payments_store_id_idx
  on public.rental_payments(store_id);
create index if not exists rental_refunds_recorded_by_idx
  on public.rental_refunds(recorded_by);
create index if not exists rental_refunds_store_id_idx
  on public.rental_refunds(store_id);
