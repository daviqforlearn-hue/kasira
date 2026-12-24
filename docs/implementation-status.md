# Kasira implementation status

This tracker follows the 30 requirements in the project SRS. A requirement is not marked complete until its UI, server-side validation, database permissions, and relevant acceptance tests have been verified.

| ID | Requirement | Status | Remaining acceptance work |
|---|---|---|---|
| NFR-001 | Product search under 2 seconds | In progress | Added active-product trigram indexes for name/SKU and a tenant-scoped server search endpoint; POS debounces requests, filters categories, shows loading/error states and ignores stale responses. Staging benchmark with 5,000 active products returned 50 matches in 12.9 ms (below the 2-second target); PostgreSQL chose a sequential scan at this small fixture size. Reproducible rollback-safe benchmark: `supabase/tests/nfr001_product_search_benchmark.sql`. Two-cashier concurrency benchmark remains. |
| FR-010 | Recover pending transactions after interruption | In progress | Server-side Menunggu Pembayaran reserves stock for 15 minutes, supports idempotent retry and cashier confirmation; Supabase Cron now expires overdue reservations every minute, marks the sale cancelled, restores stock and writes a reservation-release ledger row. Staging expiry acceptance test now verifies reserved stock restoration, one ledger row, cancellation status and idempotent repeat execution; browser/device recovery tests remain. |
| FR-007 | Open and close cashier shifts | In progress | Staging SQL acceptance passes for opening, checkout, pending-cancel lock, refund cash movement and closing reconciliation. New FR-007 test asserts cash sales only, cash-in/out movements, mismatch-note requirement and exact close reconciliation; browser acceptance tests remain. |
| NFR-004 | Backup and restore | Not started | Configure daily backups, 7-day retention and complete a restore drill under four hours. |
| FR-012 | Cancellation and returns with admin approval | In progress | Added partial return requests by original sale-item, cumulative quantity guard across pending/approved returns, manager approval/rejection, layak-jual stock restoration, rusak non-restock ledger, cash refund movement, and explicit non-cash refund confirmation. SQL acceptance covers partial quantities, over-return rejection, pending-return shift lock, stock/cash reconciliation, and cashier-vs-manager permissions; browser workflow and receipt presentation remain. |
| FR-008 | Cart and total calculation | In progress | SQL checkout and stock deduction are verified; complete browser cart editing, zero-quantity and over-stock UI tests. |
| NFR-002 | Password, session and connection security | In progress | Added 30-minute idle logout with background-tab expiry checks; verify in browser and enable Supabase leaked-password protection/session controls. |
| FR-006 | Minimum-stock alerts | In progress | Added per-product minimum thresholds (0 disables alerts), manager controls, cashier warning banner, inventory-page low-stock list and indexed query. Staging SQL verified manager insert/update, threshold comparisons and protected stock-column permissions; browser acceptance and alert dismissal/notification preferences remain. |
| NFR-003 | Stock consistency under concurrent sales | In progress | Atomic row locking and rollback are implemented; run the two-cashier last-unit concurrency test. |
| FR-015 | Camera barcode scanning | In progress | Added cashier camera scanner using the browser Barcode Detection API, rear-camera preference, supported barcode formats, full-catalog exact SKU lookup (including products beyond the first 100), automatic add-to-cart, camera permission/error handling and manual-entry fallback. Verify on Android/iOS browsers and devices without BarcodeDetector. |
| FR-009 | Cash, card, transfer and QRIS payments | In progress | SQL cash checkout and idempotent retry are verified; non-cash methods still need browser acceptance tests with manual proof confirmation. |
| FR-005 | Stock-in and stocktaking | In progress | Added manager-only per-product stocktake UI and atomic RPC: records physical count, calculates signed difference, updates stock under row lock and writes adjustment ledger; zero-difference checks create no zero-quantity movement. SQL acceptance passes; batch sessions, scan-assisted counting and browser workflow remain. |
| FR-001 | Authentication and role permissions | In progress | Staging SQL tests verify owner/customer signup metadata, rejection of user-controlled staff flags, private 5-failure/15-minute lockout, success/expiry reset and tenant checks; complete browser auth and staff-invite tests. |
| FR-014 | Important activity logs | In progress | Login, staff, sales, stock, shift and cancellation events are logged; verify coverage and immutability. |
| FR-004 | Search by barcode or name | In progress | POS uses debounced server-side name/SKU search for queries of 2+ characters, preserves local quick filtering for shorter input, keeps category filtering, and prevents stale responses; keyboard-wedge and camera barcode scanning remain separate. Verify exact-SKU Enter behavior and browser acceptance. |
| FR-002 | Admin manages users | In progress | Add staff, change role, reset password and deactivate are implemented; complete invite/deactivation end-to-end tests. |
| FR-013 | Sales, top products, stock and shift reports | In progress | Dashboard totals and top-product rankings now paginate beyond the Supabase REST row cap, scope joins to the active store, and calculate the business day in Asia/Jakarta; approved partial returns are deducted. Added a real shift reconciliation section (opening cash, expected cash, counted cash, difference, open/closed state) for shifts opened today. Cashier/hour/product filters, gross profit and CSV/Excel acceptance tests remain. |
| FR-011 | Print and reprint receipts | In progress | Added 58 mm print stylesheet, store logo/name, cashier email, payment summary, server-side print counter and COPY marker for reprints; verify on browser and a real thermal printer. |
| FR-003 | Product and category management | In progress | Added tenant-scoped category CRUD, case-insensitive unique names, product assignment, cross-store category guard and POS category filtering. Deleting a category clears product assignments without deleting products. Product CRUD validation, per-store case/whitespace-insensitive SKU uniqueness, tenant-scoped categories/POS category filtering, and reversible product deactivation are implemented. New direct/pending sales reject inactive products; already-reserved pending transactions can still be paid. Browser acceptance and bulk product workflows remain. |
| FR-017 | Store registration | In progress | Staging SQL verifies owner signup creates a store and customer signup does not; address and payment-method setup remain. |
| FR-018 | Subscription plans and limits | In progress | Plan selection exists; enforce limits, 14-day trial and non-destructive plan changes. |
| FR-022 | Digital receipt and store logo | In progress | Authenticated receipt already shows store name/logo. Added token-hash-only public receipt links, 30-day expiry, revocation that remains manageable after reload, atomic max-5-active-links-per-sale enforcement (sale-row lock in a service-role-only RPC), cashier-own-sale restriction, WhatsApp share, noindex public page, and service-role-only RLS table. RPC grants were verified: only service_role can execute it; anon/authenticated are denied. Remaining: browser share/copy/WhatsApp and expiry/revocation flow verification. |
| FR-023 | Import products from Excel/CSV | In progress | Added manager-only CSV UTF-8 import (max 2 MB/1,000 rows), required/optional header validation, tenant-scoped category matching, duplicate SKU checks, safe defaults, partial valid-row insert and row-numbered error report. Native .xlsx upload, editable column mapping/preview and browser acceptance tests remain. Excel files can currently be saved as CSV UTF-8 before import. |
| FR-025 | Download store data | In progress | Product export now paginates the complete active/inactive catalog with category, price, cost, stock, minimum stock and status. Sales CSV export now paginates all completed transactions, includes approved return deductions, and offers a full-history option (up to 50,000 transactions per export). Browser acceptance and large-dataset performance checks remain. |
| FR-021 | Discounts, member pricing, VAT and rounding | In progress | Added Staging schema and manager-only customer/member CRUD; cashier can select an active member and preview subtotal, member discount, tax and rounding. Immediate and pending checkout RPCs calculate totals server-side, persist sale/item pricing snapshots, reject inactive or cross-store members, scope idempotency keys to the tenant, and remove legacy RPC overloads. Receipts, transaction history, reports and CSV exports include pricing breakdowns. Returns allocate actual paid refunds (including tax/rounding) while keeping discounted merchandise value separate for product revenue reporting. A repeatable Staging SQL acceptance script passes nearest/up/down rounding, 10% member discount, 11% tax, pending payment confirmation, idempotent retries after member deactivation, cross-store key rejection, partial returns reconciling to the paid total, and invalid member rejection. GitHub CI TypeScript check and Next.js production build pass. Remaining: browser/device acceptance and visual regression tests. |
| FR-024 | Variants, serials, warranty and expiry | Not started | Add variant-level stock, unique serial tracking, warranty and expiry alerts. |
| NFR-005 | Tenant data isolation | In progress | Staging two-store SQL test passes: tenant A reads only its own rows, cannot read tenant B, direct stock writes are denied and cross-tenant checkout is rejected; complete browser tests. |
| FR-016 | Public website and contact form | In progress | Public pages exist; complete W01–W04 responsive and contact-form validation tests. Public landing page code links to an isolated interactive `/demo` workspace with owner, staff/cashier and customer views sharing one in-session sample dataset; includes product/stock catalog, simulated POS and customer orders, cash reconciliation and owner summaries. Latest source has checkout/order guards and role-specific carts/payment methods. Verify the latest Preview, interactive browser/mobile flows and local-only data isolation before release. |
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

Security review note: Supabase reports 12 authenticated-executable SECURITY DEFINER RPCs after adding the two return workflow RPCs. They are intentional for atomic POS operations; each checks auth.uid() and store membership/manager role, uses an empty search_path, and is not executable by anon. Security Advisor reports no critical findings. Continue reviewing these functions as features expand.\n\nAll database migrations and application changes are currently isolated to the Staging project and the `fix/audit-auth-and-sales` branch. The pending-sale expiry migration is version `20261224171303` and schedules `public.expire_pending_sales()` every minute through Supabase Cron; its execution is limited to `service_role` and the cron job owner. Do not promote anything to Production until the latest CI, Preview, browser/device acceptance tests, and backup/restore checks pass.




## Security and CI cross-check (Staging)

A read-only Supabase Staging audit of every `SECURITY DEFINER` function confirmed:

- Every public definer function pins `search_path` to the empty string.
- No public definer function is executable by `anon`.
- All 12 authenticated-executable public RPCs check `auth.uid()` and verify store membership/ownership or manager permissions (directly or through the private membership helpers) before changing tenant data.
- Receipt-share creation, scheduled pending-sale expiry, login-lockout helpers, signup trigger and receipt-print tracking are not executable by `anon` or `authenticated` where they are intended for service/trigger use.

Supabase's generic `authenticated_security_definer_function_executable` warning remains because the 12 POS RPCs intentionally need to be callable by signed-in users. It is not treated as a clean bill of health by itself: the function-level authorization checks, empty search paths, grants and tenant-isolation acceptance scripts remain release gates. Do not revoke authenticated RPC access without replacing the client call path; that would break POS operations.

CI now runs ESLint, TypeScript checking and a Next.js production build. All three checks passed on commit `a7b42a20cab11f929ed96c8599dda9c97b9fdc62`. The read-only `supabase/tests/security_definer_rpc_grants.sql` regression check also executed successfully on Staging.

## Public demo workspace

The public `/demo` route is part of the same Kasira Next.js project and uses a clearly labelled sample workspace. It is not a second app, a separate database, or a real authenticated tenant. The role switcher exposes three demo perspectives over one in-memory session dataset:

- **Owner:** sales/revenue and gross-profit summary, expected cash, low-stock alerts, recent sales/customer orders, and stock editing.
- **Staff/cashier:** product search, separate POS cart, cash/transfer/QRIS simulation, cash received/change, shift open/close and cash reconciliation, plus customer-order processing.
- **Customer:** product catalog, a separate cart and payment-method selection, simulated order creation and status tracking.

Role-specific carts and payment methods are isolated so switching perspectives does not overwrite the other role's active checkout. Checkout rechecks available stock and shift status; pending orders cannot be processed twice, and only processing orders can be marked complete. Demo reset restores the sample baseline.

All demo state is client-side and temporary. It is not persisted to Supabase, shared between different visitors, or connected to a payment provider or real cash drawer. Refreshing the page resets the simulation. The role switcher is for product demonstration only; it is not an authentication or authorization mechanism.

Release acceptance still required: verify the newest Preview commit, exercise all three role flows in a real browser (including mobile), verify payment/cart isolation across role switches, attempt duplicate order processing, change stock while an item is in a cart, close/reopen shift and reconcile cash, and confirm that no demo action writes to Supabase or Production. Do not merge or promote to Production until those checks and the wider application release gates pass.
