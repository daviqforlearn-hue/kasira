# Kasira implementation status

This tracker follows the 30 requirements in the project SRS. A requirement is not marked complete until its UI, server-side validation, database permissions, and relevant acceptance tests have been verified.

| ID | Requirement | Status | Remaining acceptance work |
|---|---|---|---|
| NFR-001 | Product search under 2 seconds | Not started | Benchmark 5,000 products and two concurrent cashiers. |
| FR-010 | Recover pending transactions after interruption | In progress | Server-side Menunggu Pembayaran now reserves stock, stores expiry at 15 minutes, supports idempotent retry, and requires cashier confirmation before payment finalization or stock release; SQL tests pass, browser/device recovery tests remain. |
| FR-007 | Open and close cashier shifts | In progress | Staging SQL acceptance passes for opening, checkout, pending-cancel lock, refund cash movement and closing reconciliation; browser acceptance tests remain. |
| NFR-004 | Backup and restore | Not started | Configure daily backups, 7-day retention and complete a restore drill under four hours. |
| FR-012 | Cancellation and returns with admin approval | In progress | Added partial return requests by original sale-item, cumulative quantity guard across pending/approved returns, manager approval/rejection, layak-jual stock restoration, rusak non-restock ledger, cash refund movement, and explicit non-cash refund confirmation. SQL acceptance covers partial quantities, over-return rejection, pending-return shift lock, stock/cash reconciliation, and cashier-vs-manager permissions; browser workflow and receipt presentation remain. |
| FR-008 | Cart and total calculation | In progress | SQL checkout and stock deduction are verified; complete browser cart editing, zero-quantity and over-stock UI tests. |
| NFR-002 | Password, session and connection security | In progress | Added 30-minute idle logout with background-tab expiry checks; verify in browser and enable Supabase leaked-password protection/session controls. |
| FR-006 | Minimum-stock alerts | In progress | Added per-product minimum thresholds (0 disables alerts), manager controls, cashier warning banner, inventory-page low-stock list and indexed query. Staging SQL verified manager insert/update, threshold comparisons and protected stock-column permissions; browser acceptance and alert dismissal/notification preferences remain. |
| NFR-003 | Stock consistency under concurrent sales | In progress | Atomic row locking and rollback are implemented; run the two-cashier last-unit concurrency test. |
| FR-015 | Camera barcode scanning | In progress | Added cashier camera scanner using the browser Barcode Detection API, rear-camera preference, supported barcode formats, automatic SKU lookup/add-to-cart, camera permission/error handling and manual-entry fallback when unsupported. Verify on Android/iOS browsers and devices without BarcodeDetector. |
| FR-009 | Cash, card, transfer and QRIS payments | In progress | SQL cash checkout and idempotent retry are verified; non-cash methods still need browser acceptance tests with manual proof confirmation. |
| FR-005 | Stock-in and stocktaking | In progress | Added manager-only per-product stocktake UI and atomic RPC: records physical count, calculates signed difference, updates stock under row lock and writes adjustment ledger; zero-difference checks create no zero-quantity movement. SQL acceptance passes; batch sessions, scan-assisted counting and browser workflow remain. |
| FR-001 | Authentication and role permissions | In progress | Staging SQL tests verify owner/customer signup metadata, rejection of user-controlled staff flags, private 5-failure/15-minute lockout, success/expiry reset and tenant checks; complete browser auth and staff-invite tests. |
| FR-014 | Important activity logs | In progress | Login, staff, sales, stock, shift and cancellation events are logged; verify coverage and immutability. |
| FR-004 | Search by barcode or name | In progress | Name/SKU search and keyboard-wedge barcode entry exist; camera scanning remains separate. |
| FR-002 | Admin manages users | In progress | Add staff, change role, reset password and deactivate are implemented; complete invite/deactivation end-to-end tests. |
| FR-013 | Sales, top products, stock and shift reports | In progress | Sales totals, top-product quantities/omzet, and CSV export now exclude unpaid transactions and subtract approved partial returns; add shift reconciliation, cashier/hour/product filters, gross profit and CSV/Excel acceptance tests. |
| FR-011 | Print and reprint receipts | In progress | Added 58 mm print stylesheet, store logo/name, cashier email, payment summary, server-side print counter and COPY marker for reprints; verify on browser and a real thermal printer. |
| FR-003 | Product and category management | In progress | Added tenant-scoped category CRUD, case-insensitive unique names, product assignment, cross-store category guard and POS category filtering. Deleting a category clears product assignments without deleting products. Product CRUD validation, per-store case/whitespace-insensitive SKU uniqueness, tenant-scoped categories/POS category filtering, and reversible product deactivation are implemented. New direct/pending sales reject inactive products; already-reserved pending transactions can still be paid. Browser acceptance and bulk product workflows remain. |
| FR-017 | Store registration | In progress | Staging SQL verifies owner signup creates a store and customer signup does not; address and payment-method setup remain. |
| FR-018 | Subscription plans and limits | In progress | Plan selection exists; enforce limits, 14-day trial and non-destructive plan changes. |
| FR-022 | Digital receipt and store logo | Not started | Add shareable receipt and include store name/logo. |
| FR-023 | Import products from Excel/CSV | In progress | Added manager-only CSV UTF-8 import (max 2 MB/1,000 rows), required/optional header validation, tenant-scoped category matching, duplicate SKU checks, safe defaults, partial valid-row insert and row-numbered error report. Native .xlsx upload, editable column mapping/preview and browser acceptance tests remain. Excel files can currently be saved as CSV UTF-8 before import. |
| FR-025 | Download store data | In progress | Product export now paginates the complete active/inactive catalog with category, price, cost, stock, minimum stock and status. Sales CSV export now paginates all completed transactions, includes approved return deductions, and offers a full-history option (up to 50,000 transactions per export). Browser acceptance and large-dataset performance checks remain. |
| FR-021 | Discounts, member pricing, VAT and rounding | In progress | Added Staging schema and manager-only customer/member CRUD; cashier can select an active member and preview subtotal, member discount, tax and rounding. Immediate and pending checkout RPCs calculate totals server-side, persist sale/item pricing snapshots, reject inactive or cross-store members, and remove legacy RPC overloads. Receipts, transaction history, reports and CSV exports now include pricing breakdowns. Returns allocate actual paid refunds (including tax/rounding) while keeping discounted merchandise value separate for product revenue reporting. Staging SQL acceptance passed for nearest/up/down rounding, 10% member discount, 11% tax, pending payment confirmation, partial returns reconciling to the paid total, and invalid member rejection. Remaining: browser acceptance, receipt/CSV rendering, and regression tests. |
| FR-024 | Variants, serials, warranty and expiry | Not started | Add variant-level stock, unique serial tracking, warranty and expiry alerts. |
| NFR-005 | Tenant data isolation | In progress | Staging two-store SQL test passes: tenant A reads only its own rows, cannot read tenant B, direct stock writes are denied and cross-tenant checkout is rejected; complete browser tests. |
| FR-016 | Public website and contact form | In progress | Public pages exist; complete W01–W04 responsive and contact-form validation tests. |
| FR-020 | Offline sales and synchronization | Not started | Add durable offline queue, conflict handling and duplicate-safe sync. |
| FR-019 | Multi-branch and consolidated reports | Not started | Add up to five branches, branch-scoped roles and consolidated/per-branch reporting. |

## Implementation order

1. Finish shift and checkout acceptance tests, then close the remaining authentication/security settings.
2. Pending transaction recovery and returns.
3. Receipt printing and report reconciliation.
4. Stocktaking, minimum-stock alerts, product categories and barcode scanning.
5. Discounts/tax, imports/exports, digital receipts and product variants.
6. Multi-branch and offline synchronization.
7. Backup/restore drill, performance benchmark and full responsive regression testing.

Security review note: Supabase reports 12 authenticated-executable SECURITY DEFINER RPCs after adding the two return workflow RPCs. They are intentional for atomic POS operations; each checks auth.uid() and store membership/manager role, uses an empty search_path, and is not executable by anon. Security Advisor reports no critical findings. Continue reviewing these functions as features expand.\n\nAll database migrations and application changes are currently isolated to the Staging project and the `fix/audit-auth-and-sales` branch. Do not promote them to Production until the Preview/CI checks and acceptance tests pass.
