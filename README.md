# Kasira

Aplikasi kasir, stok, dan laporan untuk toko retail. Dibangun dengan Next.js (App Router), Tailwind CSS, dan Supabase.

## Fitur
- Landing page dan halaman harga
- Daftar dan masuk (Supabase Auth), toko dibuat otomatis saat daftar
- Kasir: pencarian, scan barcode (ketik SKU lalu Enter), keranjang, kembalian otomatis
- Transaksi atomik di database: cek stok, kurangi stok, simpan struk dalam satu proses
- Produk: tambah, hapus, tambah stok, peringatan stok menipis
- Laporan: penjualan hari ini, 30 hari, rata-rata, barang terlaris
- Pengaturan toko
- Row Level Security: setiap toko hanya melihat datanya sendiri

## Menjalankan lokal
1. Buat project di supabase.com.
2. Buka SQL Editor, tempel isi `supabase/schema.sql`, lalu Run. Setelah itu jalankan `supabase/migration-v2.sql` dengan cara yang sama.
3. Di Authentication > Providers > Email, matikan "Confirm email" jika ingin langsung masuk setelah daftar.
4. Salin `.env.example` menjadi `.env.local` dan isi URL serta anon key dari Project Settings > API.
5. Jalankan:
   ```bash
   npm install
   npm run dev
   ```

## Simpan ke GitHub
```bash
git init
git add .
git commit -m "Kasira: versi awal"
git branch -M main
git remote add origin https://github.com/daviqforlearn-hue/kasira.git
git push -u origin main
```

## Deploy ke Vercel
1. Di Vercel, pilih Add New > Project, lalu import repo dari GitHub.
2. Di Environment Variables, tambahkan `NEXT_PUBLIC_SUPABASE_URL` dan `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
3. Klik Deploy.
4. Di Supabase > Authentication > URL Configuration, isi Site URL dengan domain Vercel Anda.

## Variabel server
- `SUPABASE_SERVICE_ROLE_KEY`: dipakai untuk hapus akun, tambah pengguna, dan reset kata sandi staf. Isi di Vercel dan `.env.local`, jangan diekspos ke browser.

## Migrasi database

Untuk instalasi baru, jalankan berurutan:
1. `supabase/schema.sql`
2. `supabase/migration-v2.sql`
3. `supabase/migration-v3.sql`
4. `supabase/migration-v4.sql`
5. `supabase/migration-v6.sql`
6. `supabase/migration-v7.sql`

Migrasi v4, v6, dan v7 telah diterapkan pada project Kasira yang terhubung. Migrasi berikutnya sengaja dipisahkan agar tidak memutus versi aplikasi yang sedang berjalan:
- `migration-v5.sql`: kunci RPC percobaan login ke `service_role`; jalankan setelah kode login Server Action terbaru aktif di production.
- `migration-v8.sql`: cabut hak update langsung kolom stok; jalankan setelah Server Action penyesuaian stok terbaru aktif di production.

Jangan menerapkan migrasi v5 atau v8 sebelum deployment aplikasi yang sesuai selesai dan terverifikasi.
