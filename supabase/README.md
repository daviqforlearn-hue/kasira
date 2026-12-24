# Supabase database migrations

The canonical, ordered migration history is in `supabase/migrations/`. Its versions are aligned with the Staging project's migration ledger.

The files `schema.sql` and `migration-v2.sql` through `migration-v8.sql` are legacy manual SQL snapshots kept for reference. Do not run those files separately when using the tracked migration history, or schema changes may be applied twice.

For a new environment, apply the files in `supabase/migrations/` in version order. For the existing Production project, do not apply pending migrations until its schema, data-retention plan, and deployment have been explicitly reviewed.
