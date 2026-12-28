# Kasira

Aplikasi kasir dan pengelolaan toko berbasis Next.js App Router, Tailwind CSS, dan Supabase.

## Fitur utama

- Registrasi pemilik usaha dan pelanggan, login aman, pengelolaan admin/kasir, serta pembatasan akses berdasarkan toko.
- Kasir dengan pencarian nama/SKU seluruh katalog, pemindai barcode kamera pada browser yang mendukung, keranjang, pembayaran tunai/non-tunai, dan struk.
- Shift kasir, transaksi menunggu pembayaran, pemesanan stok sementara 15 menit, serta pelepasan stok otomatis untuk transaksi kedaluwarsa.
- Produk, kategori, stok masuk, stok minimum, stok opname, dan ledger pergerakan stok.
- Member/pelanggan, diskon, pajak, pembulatan, retur parsial, dan persetujuan pembatalan/retur.
- Struk digital yang dapat dibagikan, ekspor produk/penjualan CSV, dan laporan omzet/barang terlaris.

## Menjalankan lokal

1. Siapkan project Supabase.
2. Salin `.env.example` menjadi `.env.local`.
3. Isi environment variables:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY` (server-only, jangan gunakan prefix `NEXT_PUBLIC_`)
   - `NEXT_PUBLIC_SITE_URL` (URL aplikasi untuk callback Auth)
   - `SIGNUP_ENABLED=true` dan `NEXT_PUBLIC_SIGNUP_ENABLED=true` hanya setelah peluncuran siap; tanpa kedua flag tersebut pendaftaran akun tetap ditutup.
4. Terapkan seluruh file dalam `supabase/migrations/` secara berurutan pada database baru.
5. Instal dependensi dan jalankan:
   ```bash
   npm install
   npm run dev
   ```

## Database

Folder `supabase/migrations/` adalah sumber migrasi kanonis dan urutannya harus dipertahankan. File `schema.sql` serta `migration-v2.sql` sampai `migration-v8.sql` adalah snapshot lama untuk referensi; jangan jalankan bersama riwayat migrasi kanonis karena dapat menggandakan perubahan.

Migrasi terbaru mengaktifkan Supabase Cron untuk membatalkan transaksi menunggu pembayaran yang melewati batas 15 menit dan mengembalikan stok reservasinya. Pastikan job `kasira-expire-pending-sales` aktif pada project Supabase.

Semua perubahan dalam branch pengerjaan saat ini diterapkan pada Supabase Staging. Jangan menerapkan migrasi ke Production sebelum review skema/data, deployment aplikasi yang sesuai, backup, dan acceptance test selesai.

## GitHub dan Vercel

Push ke branch yang terhubung memicu GitHub Actions untuk TypeScript check dan Next.js production build. Integrasi GitHub–Vercel dapat memicu Preview deployment otomatis jika kuota dan layanan Vercel tersedia. Deployment yang gagal karena batas kuota perlu diverifikasi atau dipicu ulang setelah batas tersedia; jangan menganggap Preview lama sebagai versi terbaru.


## Demo workspace

Halaman `/demo` menyediakan pilihan workspace yang terpisah berdasarkan jenis usaha dan peran:

- Pemilik Toko: katalog, persediaan, POS, laporan, dan cabang.
- Pemilik Rental: armada, booking, status sewa, dan pengembalian.
- Pemilik UMKM Lain: operasional penjualan dan persediaan untuk usaha umum.
- Staf Toko/Kasir: shift, transaksi, pembayaran, dan antrean offline.
- Staf Rental: persiapan kendaraan, serah-terima, dan pengembalian.
- Pelanggan Toko dan Pelanggan Rental: tampilan pelanggan dengan akses terbatas sesuai konteks usaha.

Data di halaman demo hanya simulasi browser dan tidak membuat transaksi atau akun sungguhan.
