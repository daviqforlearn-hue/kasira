# SRS Traceability — Kasira

Source of truth: `SRS – Website Kasir Toko Retail.pdf` and its Requirements CSV, supplied in the project export dated 24 December 2026. This matrix preserves the original requirement IDs and acceptance wording. Status is intentionally conservative: a feature is not Verified until UI, server validation, database permissions, happy path, edge cases and the required device/browser acceptance are evidenced.

Allowed statuses: `Not started`, `In progress`, `Implemented — unverified`, `Verified`.

## Functional requirements

| ID | Original requirement | Acceptance criteria from SRS | Current implementation and evidence | Remaining work | Status |
|---|---|---|---|---|---|
| FR-001 | Autentikasi dan hak akses per peran | Kasir tidak bisa membuka halaman atau API admin; akun dikunci 15 menit setelah 5 kali gagal. | Supabase Auth, role guards, server-side role checks, private login lockout helpers; Staging auth/tenant SQL tests. | Browser login/logout, failed-login lockout, expired session, direct route/action/RPC denial, email confirmation. | In progress |
| FR-002 | Admin mengelola pengguna | Tambah, ubah peran, reset password, nonaktifkan; akun nonaktif tidak bisa login. | User administration UI/actions for add, role change, password reset and deactivate. | End-to-end staff invite, deactivate/reactivate, reset and non-active login tests. | In progress |
| FR-003 | Admin mengelola produk dan kategori | Barcode ganda dan harga negatif ditolak; produk nonaktif tidak bisa dijual. | Product/category CRUD, normalized tenant SKU uniqueness, active/inactive controls, server checkout guard. | Browser CRUD/validation, duplicate normalization edge cases, category cross-tenant and bulk workflow. | In progress |
| FR-004 | Pencarian produk lewat barcode atau nama | Scan barcode terdaftar menambah produk; barcode tak dikenal menampilkan pesan. | Debounced server name/SKU search, category filter, exact SKU lookup, camera scanner and manual fallback. | Keyboard-wedge scanner, exact-SKU Enter, unknown barcode and stale-response browser acceptance. | In progress |
| FR-005 | Pencatatan stok masuk dan opname | Setiap perubahan mencatat qty, alasan, pengguna, waktu; stok tidak bisa negatif. | Stock-in, atomic per-product stocktake and inventory ledger; SQL acceptance. | Batch stocktake only if SRS screen flow requires it; browser workflow and physical scanner acceptance. | In progress |
| FR-006 | Peringatan stok minimum | Produk dengan stok <= minimum muncul di daftar peringatan. | Per-product threshold, cashier warning, low-stock list and indexed query. | Browser threshold editing, dismiss/notification preference behavior and branch-level visual acceptance. | In progress |
| FR-007 | Buka dan tutup shift kasir | Kas seharusnya = modal + penjualan tunai - pengembalian tunai; selisih wajib diberi keterangan. | Shift open/close, cash movement ledger and reconciliation; approved cash returns create a cash-out movement and reduce expected cash; `fr007_shift_reconciliation.sql` now executes a real approved cash-return flow. | Separate cashier browser sessions, cash-in/out edge cases, empty/invalid count and close with pending work. | In progress |
| FR-008 | Keranjang dan perhitungan total | Item bisa ditambah, diubah, dihapus; total = jumlah subtotal; qty 0 atau melebihi stok ditolak. | Atomic server checkout, cart validation and stock deduction. | Browser add/edit/remove, zero/negative/over-stock qty, price changes while cart is open and duplicate-click tests. | In progress |
| FR-009 | Pembayaran tunai, kartu, transfer, dan QRIS (manual) | Uang kurang ditolak; kembalian benar; kartu, transfer, dan QRIS butuh konfirmasi kasir setelah cek bukti masuk; klik ganda tidak membuat transaksi ganda. | Cash checkout, configured payment-method enforcement, pending non-cash payment and idempotency guards. | Browser proof confirmation for card/transfer/QRIS, retry/double-click and failure recovery. | In progress |
| FR-010 | Transaksi menunggu dipulihkan setelah gangguan | Setelah browser ditutup, transaksi menunggu bisa dibuka lagi; stok dilepas saat batal; batas 15 menit sesuai BR-03. | 15-minute reservation, recovery lookup, idempotent confirmation/cancel and scheduled expiry with stock-ledger release; `fr010_pending_sale_expiry.sql`. | Browser close/reopen, second device, expired reservation, cashier confirmation and close-shift behavior. | In progress |
| FR-011 | Cetak dan cetak ulang struk | Struk 58 mm memuat nomor, waktu, kasir, item, total, metode, bayar, kembalian; cetak ulang ditandai SALINAN. | 58 mm print stylesheet, store identity/logo, payment summary, server print counter and COPY marker. | Browser print, mobile print, actual 58 mm thermal printer, reprint count and printer-failure handling. | In progress |
| FR-012 | Pembatalan dan retur dengan persetujuan admin | Alasan wajib; qty retur tidak melebihi qty terjual; stok dan kas tercatat sesuai kondisi barang. | Partial return, manager approval/rejection, condition-aware stock ledger, cash refund and non-cash confirmation; `fr021_pricing_returns.sql` plus return/security checks. | Browser cashier request/admin approval, receipt/report reconciliation, full/partial and cash/non-cash refund cases. | In progress |
| FR-013 | Laporan penjualan, produk terlaris, stok, dan shift | Filter tanggal dan cabang; per jam, barang, kasir; laba kotor dari harga beli; total sama dengan transaksi Lunas dikurangi retur; ekspor Excel dan CSV. | Added validated inclusive WIB date range and accessible-branch filters; report now groups sales by hour, cashier, product and branch, reconciles approved returns, computes gross profit from cost snapshots, shows current stock totals/value/low-stock rows, and exports CSV/XLSX using the exact same date/branch filters. | Authenticated browser acceptance for date boundaries, branch access, partial returns, CSV/XLSX parity and large datasets. | Implemented — unverified |
| FR-014 | Log aktivitas penting | Login, ubah harga, ubah stok, batal, dan retur tercatat; log tidak bisa diubah dari aplikasi. | Activity logging for login, staff, sales, stock, shifts, cancellations and returns; read-only access controls. | Coverage audit for every sensitive action, immutability/RLS tests and browser review. | In progress |
| FR-015 | Pindai barcode lewat kamera HP/tablet | Barcode terbaca dalam 3 detik pada cahaya toko; pencarian manual tetap tersedia saat kamera gagal. | Browser Barcode Detection API, rear-camera preference, supported formats, exact SKU lookup and manual fallback. | Real Android Chrome and iOS Safari permission/scan/fallback tests; measure scan time under store lighting. | In progress |
| FR-016 | Website publik dan formulir kontak | Halaman W01–W04 tampil di HP dan desktop; formulir tervalidasi, menampilkan pesan sukses atau gagal. | W01–W04 routes, contact API, validation, honeypot, HMAC IP fingerprint rate limit and scheduled cleanup; Staging contact/rate-limit tests. | Responsive browser acceptance at 360px and desktop, required shop-type options, invalid submission and success/failure feedback. Email/WhatsApp delivery and operator inbox are not required by this SRS. | In progress |
| FR-017 | Pendaftaran akun toko | Isi nama toko, alamat, cara pembayaran; akun pemilik bisa langsung login. | Owner onboarding provisions the primary branch and a 14-day Multi-cabang trial for each new owner; customer signup remains isolated. Staging registration, payment-method and trial lifecycle acceptance pass. | Browser signup, email confirmation, duplicate account and post-confirmation login acceptance. | In progress |
| FR-018 | Paket langganan dan batasnya | Batas sesuai BR-08; coba 14 hari; ganti paket tidak menghapus data. | New owner signup receives exactly 14 days of Multi-cabang access without card or auto-charge. Staging migration adds trial timestamps/status, scheduled and checkout-synchronous expiry-to-Free, pauses additional branches and branch assignments, pauses cashiers above the Free limit, and preserves every record. Plan downgrades are also enforced: Toko pauses excess branches but keeps unlimited cashiers; Gratis pauses excess branches and cashiers above one. Upgrade to Toko restores paused cashiers; upgrade to Multi-cabang restores paused branches and assignments. `fr018_multi_branch_trial_lifecycle.sql` passes. | Current Preview browser acceptance for signup, countdown, expiry and staged Toko/Multi restoration; verify staff access and Free cashier/transaction limits after expiry. | In progress |
| FR-019 | Multi-cabang dan laporan gabungan | Sampai 5 cabang; akses per peran tiap cabang; laporan bisa digabung atau per cabang. | Branch provisioning/backfill, branch membership and RLS, active branch UI, scoped POS/inventory/rental/history, consolidated reports and atomic transfers; saved branch preferences are validated against active, accessible branches and safely fall back after deactivation; branch SQL acceptance and concurrent transfer test. | Browser acceptance on current Preview, staff cross-branch denial and broader concurrency/load tests. | In progress |
| FR-020 | Penjualan saat internet putus dan sinkronisasi | Transaksi tunai tersimpan walau browser ditutup; sinkron tanpa duplikat; stok negatif ditandai. | Durable IndexedDB cash queue, idempotent sync, branch/shift/cashier validation, snapshot checks, retained stock conflicts, manager resolution and shift-close guard; Staging SQL acceptance. | Real browser crash/restart, offline/online transition and two-device sync/conflict tests. | In progress |
| FR-021 | Diskon, harga anggota, PPN, pembulatan | Diskon per item, transaksi, pelanggan; total sesuai BR-07 dan tampil di struk. | Customer/member discount percentage, server-side discount/tax/rounding snapshots, returns allocation and receipt/report/export values; `fr021_pricing_returns.sql`. | Browser/device acceptance for all rounding modes, member eligibility, receipt and return reconciliation. | In progress |
| FR-022 | Struk digital dan logo toko | Struk bisa dikirim ke pelanggan dan memuat nama serta logo toko. | Public receipt token hash, 30-day expiry, revocation, max-five active links, WhatsApp share, noindex and store logo. | Browser share/copy/WhatsApp, expiry/revoke reload, concurrent active-link limit and token non-disclosure tests. | In progress |
| FR-023 | Impor produk dari Excel/CSV | Pemetaan kolom nama, harga, stok awal; baris salah ditolak dengan alasan. | CSV UTF-8 and native XLSX import now include server-parsed preview, editable field-to-header mapping, common Indonesian/English header suggestions, and server-side mapping validation. Imported products and category lookups are scoped to the selected active branch; SKU collision checks remain store-wide. Existing 2 MB/1,000-row limits, partial valid-row insert and row-numbered errors remain. | Browser acceptance for unusual headers, optional-field omission, malformed/oversized workbook, formula injection, duplicate SKU and partial row failures. | In progress |
| FR-024 | Varian, nomor seri, garansi, kedaluwarsa | Stok per varian; nomor seri unik dan tercatat saat dijual; peringatan barang mendekati kedaluwarsa. | Variant/attribute label is stored on each product row; each row has its own SKU/barcode, price, stock, minimum stock and branch scope. Serial tracking/assignment/reservation/return/warranty/transfer, warranty resolution through stock ledger, expiry blocking/alerts and daily deduplicated notifications are implemented and covered by Staging lifecycle tests. Product rows are not grouped into a parent/child variant selector. | Verify separate variant rows through import, POS, stock-in/opname, branch transfer and reporting; add parent/child variant grouping only if the original SRS requires it; browser acceptance; tenant isolation for serial/notification tables. | In progress |
| FR-025 | Unduh data toko | Pemilik bisa mengunduh daftar barang dan riwayat penjualan kapan saja. | Owner/admin product and sales CSV/XLSX exports with pagination, return/pricing snapshots, UTF-8 and WIB dates. | Open exported XLSX in Excel/LibreOffice, formula injection, tenant isolation, large dataset and browser acceptance. | In progress |
| NFR-001 | Pencarian produk selesai di bawah 2 detik | 95% pencarian < 2 detik pada 5.000 produk dan 2 kasir. | Staging benchmark with 5,000 active products and two concurrent search sessions (100 searches per session): p95 13.280 ms and 13.435 ms; max 20.364 ms and 17.793 ms. Exact POS query (store, branch, active, name/SKU ILIKE, name order, limit 100); rollback-safe repeatable 100-sample test `nfr001_product_search_benchmark.sql`. | Authenticated end-to-end browser/API p95 on a realistic tenant; Staging DB benchmark passes the target by a wide margin. | In progress — DB benchmark passed |
| NFR-002 | Keamanan password, sesi, dan koneksi | Hash Argon2 atau bcrypt; HTTPS; sesi berakhir setelah 30 menit tanpa aktivitas. | Supabase Auth password hashing, HTTPS deployment platform and 30-minute idle logout/background expiry. | Browser idle timeout, cookie/session review and Supabase leaked-password/session controls verification. | In progress |
| NFR-003 | Konsistensi stok saat transaksi bersamaan | Uji 2 kasir membeli unit terakhir bersamaan: hanya satu berhasil. | Staging two-cashier final-unit race passed: exactly one sale committed and no oversell; transfer concurrency also passed. | Browser test using two independently authenticated cashier sessions and checkout vs return/stocktake race. | In progress |
| NFR-004 | Backup dan pemulihan data | Backup tiap 24 jam, disimpan 7 hari; uji pulih selesai < 4 jam. Kehilangan data maksimal 24 jam. | Encrypted daily pg_dump workflow, **7-day** artifact retention, SHA-256 manifest, automated isolated PostgreSQL 16 restore drill and runbook. | Configure GitHub secrets, verify daily artifact, full isolated Supabase project restore, measure RTO/RPO and confirm Production backup plan. | In progress |
| NFR-005 | Pemisahan data antar toko | Pengguna satu toko tidak bisa membaca atau mengubah data toko lain lewat halaman atau API. | RLS, private tenant helpers, scoped server actions/RPCs and Staging two-store SQL isolation test. | Extend tenant-isolation acceptance to every new branch, offline, serial, notification, rental, promotion and export surface; browser/API tests. | In progress |

## Business rules (exact source wording)

| ID | Rule |
|---|---|
| BR-01 | Penjualan online ditolak jika stok kurang. Penjualan offline yang membuat stok negatif saat sinkronisasi tetap dicatat dan ditandai untuk diperiksa admin. |
| BR-02 | Harga pada transaksi disalin saat dijual, tidak ikut berubah jika harga produk diubah. |
| BR-03 | Stok dipesan saat transaksi berstatus Menunggu Pembayaran dan dilepas jika batal atau lewat 15 menit. Sebelum membatalkan otomatis, kasir diminta memastikan uang belum diterima. |
| BR-04 | Transaksi Lunas tidak dihapus, hanya dibatalkan atau diretur dengan persetujuan admin. |
| BR-05 | Kasir hanya bisa bertransaksi saat shift terbuka. |
| BR-06 | Sinkronisasi ulang tidak boleh menggandakan transaksi. |
| BR-07 | Diskon tidak boleh membuat total negatif. Diskon, PPN, dan pembulatan disimpan pada transaksi. |
| BR-08 | Paket Gratis: 1 kasir, 1 cabang, 300 transaksi per bulan. Toko (Rp149.000/bulan): kasir tanpa batas. Multi-cabang (Rp349.000/bulan): sampai 5 cabang. |

## Screen traceability

### Public website

| ID | SRS screen | Current route | Status / remaining |
|---|---|---|---|
| W01 | Beranda: hero, manfaat, fitur, jenis toko, langkah mulai, FAQ, coba gratis | `/` | In progress — responsive/browser acceptance |
| W02 | Fitur: transaksi, stok, laporan, pengaturan | `/fitur` | In progress — content and responsive acceptance |
| W03 | Harga: Gratis, Toko, Multi-cabang, FAQ biaya | `/harga` | In progress — explain 14-day Multi-cabang trial, no card/no auto-charge, expiry-to-Free and responsive acceptance |
| W04 | Kontak: nama, email, jenis toko, pertanyaan, success/failure | `/kontak`, `/api/contact` | In progress — responsive form acceptance, validation and success/failure feedback |

### Cashier screens

| ID | SRS screen | Current route/component | Status / remaining |
|---|---|---|---|
| S01 | Login: username/password; invalid, locked, offline states | `/login` | In progress — browser auth/lockout states |
| S02 | Open shift: opening cash and validation | `/kasir` shift flow | In progress — browser edge states |
| S03 | POS: search/scan/products/cart/discount/customer/total; mobile full-screen product list and separate cart; tablet 60/40 split | `/kasir`, `src/components/pos-client.tsx` | Implemented — unverified: mobile product list is full screen with fixed item-count/total/cart bar and a separate cart screen; tablet uses a 60/40 product/cart split. Authenticated viewport and device acceptance remain |
| S04 | Payment: cash/card/transfer/QRIS, received amount, quick amount, confirm/cancel | POS payment flow | In progress — non-cash proof confirmation and failure tests |
| S05 | Success: change, print, send receipt, new transaction; printer failure | `/riwayat/[id]` receipt | In progress — browser/thermal printer acceptance |
| S06 | History: search receipt number, status filter, details, continue, reprint, request cancel/return | `/riwayat`, `/riwayat/[id]` | In progress — own-sale RLS and 100-row history pagination are enforced; cashier can look up one exact receipt by code for return only, with branch authorization and manager approval; browser acceptance remains |
| S07 | Close shift: expected cash, physical cash, difference, note; block pending transactions | `/kasir` shift flow | In progress — browser close/reconciliation states |

### Admin screens

| ID | SRS screen | Current route | Status / remaining |
|---|---|---|---|
| A01 | Dashboard: today sales, transaction count, low stock, approval requests | `/kasir` manager workspace | In progress — added branch-scoped today sales amount/count, low-stock count, pending cancellation/return approval count and links; authenticated browser acceptance and comparison with source transactions remain |
| A02 | Products: list/search/create/edit/deactivate/categories/variants/import | `/produk` | In progress — import mapping and browser acceptance |
| A03 | Stock-in, stocktake, movement history | `/stok`, `/stok/opname`, `/stok/transfer` | In progress — browser/scan-assisted acceptance |
| A04 | Users: list/add/role/reset/deactivate | `/pengaturan/pengguna` | In progress — invite/deactivation browser acceptance |
| A05 | Cancel/return details, reason, approve/reject | `/riwayat` approval flow | In progress — end-to-end browser acceptance |
| A06 | Reports: date/branch filters, hourly/product/cashier, gross profit, top products, shifts, CSV/XLSX | `/laporan` | Implemented — unverified: date/branch filters, hourly/product/cashier breakdown, gross profit, stock, top products, shifts and matched CSV/XLSX export. Authenticated browser/export parity acceptance remains |
| A07 | Activity log: time/user/action | `/pengaturan/log` | In progress — coverage and immutability audit |
| A08 | Store profile/logo/branches/payment methods/VAT/rounding/plan/download data | `/pengaturan`, `/pengaturan/cabang` | In progress — show trial start/end/countdown, expiry-to-Free, upgrade request and retained read-only branches/staff |

## Demo alignment

The same-app `/demo` route is a clearly labelled client-side simulation, not a real tenant and not a security boundary.

- Owner: business summary, stock, products, promotions, branch management/transfer and rental operations.
- Staff/cashier: POS, cash/non-cash simulation, change, per-branch shift and cash reconciliation, offline cash queue/sync.
- Customer: restricted account view matching the actual customer account. The SRS explicitly excludes an online shop; do not add a fictitious customer shopping/booking workflow.
- Demo state is temporary and must never write to Supabase or Production.
- Branch-aware demo stock, transfer, offline queue branch snapshot and per-branch shift state stay consistent with production semantics. The owner demo also exposes customer/member discount selection by customer percentage, variant labels, per-product minimum stock, expiry dates/alerts and warranty duration. The demo now simulates per-unit serial registration, online sale assignment, offline-sale guard, branch-aware transfer, return/restock, warranty claim and repair. Playwright covers the offline guard, sale assignment and return/restock; authenticated production serial flows still require real-tenant browser acceptance.

## Release gates and known blockers

1. Do not mark a requirement Verified until its listed UI, server/database security, edge cases and acceptance evidence all pass on the current commit.
2. No browser/device acceptance is claimed until the newest Preview commit is available and actually exercised. Current Preview history is stale relative to this branch.
3. Real Android/iOS camera and 58 mm printer tests require physical devices.
4. FR-018 policy and Staging database lifecycle are implemented: 14-day Multi-cabang trial, no card/auto-charge, scheduled expiry-to-Free, primary branch retained, excess branches/assignments and cashiers above the Free limit paused without deleting data. Upgrade to Toko restores paused cashier accounts; upgrade to Multi-cabang restores branches and assignments. The rollback-safe Staging acceptance test passes. Newest Preview browser signup/countdown/expiry/upgrade acceptance and full real-account access verification remain. No payment gateway or automatic charge is implied.
5. FR-016 email/WhatsApp delivery requires provider credentials and an authorized operator identity. Do not claim delivery is active before a provider response.
6. NFR-004 operational backup activation requires `KASIRA_DATABASE_URL` and `BACKUP_AGE_RECIPIENT` GitHub secrets; full isolated Supabase recovery project drill remains.
7. Never touch Supabase Production, merge PR #1, or deploy/promote Vercel without the explicit release authorization.


## Additional screen acceptance implemented

- S06 receipt history uses an authenticated SECURITY INVOKER RPC for own-sale history, supports status/date filters and pagination, and uses a separate guarded SECURITY DEFINER lookup for exactly one 8-character receipt when a cashier requests a return. `fr026_receipt_history_search.sql` and `fr026_cashier_receipt_return_lookup.sql` verify prefix, status, date, cross-tenant, cashier isolation and anonymous-execution behavior. Authenticated browser acceptance remains.
- A01 and FR-013 were completed at the UI implementation level on the current branch: branch-scoped manager dashboard cards and the date/branch-filtered report with hourly, cashier, product, branch and stock summaries. These remain `In progress` / `Implemented — unverified` until real authenticated browser acceptance.

- Cashier visibility hardening: permissive branch-wide SELECT policies on `sales`, `cashier_shifts`, and `sale_returns` were replaced with own-sale/own-shift/requested-return or manager scopes. Cashier cross-sale access is limited to the exact 8-character receipt lookup for a return request; `fr026_cashier_receipt_return_lookup.sql` verifies this boundary.

- NFR-001 Staging concurrency run: two independent database sessions each executed 100 repetitions of the exact POS search against 5,000 active products concurrently. p95 was 13.280 ms and 13.435 ms respectively (max 20.364 ms / 17.793 ms). This is database-side query latency, not full browser/network latency.

- FR-007 cash reconciliation acceptance now creates and approves a cash return through the actual return RPCs; it verifies the resulting cash-out movement is deducted from expected till cash. A transfer sale remains excluded from physical cash.
