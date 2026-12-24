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
