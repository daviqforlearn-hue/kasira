# Kasira database backup and restore

## Backup schedule and protection

The repository workflow `.github/workflows/database-backup.yml` creates a daily PostgreSQL custom-format dump at 19:17 UTC (02:17 WIB), validates that PostgreSQL can read the dump catalog, encrypts it with age, and stores the encrypted artifact for 30 days.

The workflow requires two repository Actions secrets:

- `KASIRA_DATABASE_URL`: a dedicated database connection string for the project being backed up. Use the direct connection or a session-mode pooler that supports pg_dump. Never commit it.
- `BACKUP_AGE_RECIPIENT`: the public age recipient corresponding to the private recovery identity. Keep the private identity outside GitHub logs and source control.

The scheduled workflow runs only from the repository's default branch. Until the workflow is merged into that branch and both secrets are configured, no scheduled off-site backup is being produced by this workflow.

## Restore procedure

1. Pause application writes and record the incident time in UTC.
2. Download the latest known-good `kasira-db-backup-*` artifact from GitHub Actions.
3. Verify the encrypted file using `sha256sum --check SHA256SUMS`.
4. Decrypt it in a trusted recovery environment with the private age identity:
   `age --decrypt --identity /secure/path/backup.agekey --output kasira.dump kasira.dump.age`.
5. Restore to a newly provisioned, isolated Supabase recovery project first. Set `BACKUP_AGE_IDENTITY` and `RECOVERY_DATABASE_URL`, then run `scripts/restore-drill.sh kasira.dump.age`. The script decrypts, restores in one transaction, and checks required tables, RLS and checkout RPC presence. It is a database-level drill; restoring to a working Supabase project still requires the platform-specific restore procedure and reconfiguration. Do not point it at Production.
6. Validate schema migrations, row counts for stores/products/sales, RLS policies, RPC execution, Auth sign-in, and any required Storage objects.
7. Only after business-owner approval, plan the Production cutover. Preserve the pre-restore Production state before any destructive action.

## Scope and limitations

- The PostgreSQL dump contains database schemas and data. Supabase Storage object bytes are not included by pg_dump; export and restore Storage objects separately if the application begins storing user files there.
- The workflow validates dump readability but does not perform an automatic full restore into a second Supabase project. A restore drill must be performed in an isolated recovery project and its result recorded.
- Supabase-managed daily backups depend on the project's billing plan. Pro includes 7 days, Team 14 days, Enterprise up to 30 days; Free does not include automatic backups. Confirm the active Production project's plan in Supabase Dashboard > Organization > Billing and its Database > Backups page before treating platform backups as active.
- Supabase PITR is a paid add-on. Do not enable it without explicit budget approval.

## Automated isolated restore drill

The workflow `.github/workflows/backup-restore-drill.yml` creates an ephemeral PostgreSQL 16 service, generates a throwaway age keypair, builds a fixture database, dumps and encrypts it, and invokes the same `scripts/restore-drill.sh` used by the operational runbook. It then asserts restored store/product/sale/branch/offline-sale rows, RLS policy metadata, and the checkout function. It uses no Production credentials and destroys the runner after the job.

This verifies the restore script against PostgreSQL and the expected core objects. It does **not** replace a restore drill into an isolated Supabase recovery project, including Supabase Auth/storage/platform configuration.

## Acceptance evidence required

- [ ] Automated isolated PostgreSQL restore-drill workflow passes on the latest commit.
- [ ] Both GitHub secrets are configured on the default branch.
- [ ] A scheduled backup completed and the encrypted artifact is present.
- [ ] SHA-256 verification and age decryption succeeded.
- [ ] A full restore into an isolated recovery project completed.
- [ ] Application smoke tests passed against the restored project.
- [ ] Recovery duration and data-loss window were recorded to validate RTO/RPO.
