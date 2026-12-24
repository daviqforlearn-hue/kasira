import Link from "next/link";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Fitur Kasira",
  description: "Kenali modul operasional retail dan rental di Kasira.",
};

const groups = [
  { no: "01", title: "Transaksi di meja kasir", intro: "Alur penjualan dibuat ringkas agar staf bisa fokus melayani pelanggan.", items: ["Cari produk dan susun keranjang", "Hitung total dan kembalian tunai", "Catat tunai, transfer, kartu, atau QRIS", "Simpan transaksi dan akses riwayat struk"] },
  { no: "02", title: "Produk dan persediaan", intro: "Data produk dan pergerakan stok berada dalam satu tempat.", items: ["Kelola produk, kategori, SKU, dan harga", "Catat stok masuk dan penyesuaian", "Lakukan stok opname", "Pantau produk yang mendekati batas stok minimum"] },
  { no: "03", title: "Shift dan tanggung jawab", intro: "Aktivitas kasir tercatat berdasarkan shift dan hak akses.", items: ["Buka shift dengan modal awal", "Pantau transaksi kasir sesuai akses", "Tutup shift dengan pencatatan kas fisik", "Pisahkan akses pemilik dan staf"] },
  { no: "04", title: "Laporan dan kendali", intro: "Pemilik mendapat gambaran operasional tanpa harus mengumpulkan catatan manual.", items: ["Lihat ringkasan penjualan", "Tinjau transaksi dan aktivitas", "Pantau stok dan pergerakannya", "Ekspor data laporan yang tersedia"] },
  { no: "05", title: "Operasional rental", intro: "Kelola unit dan jadwal sewa dalam alur yang terpisah dari penjualan retail.", items: ["Daftarkan kendaraan, alat, kamar, atau aset sewaan", "Atur tarif per jam atau per hari dan deposit", "Catat booking, konfirmasi, mulai sewa, dan penyelesaian", "Cegah jadwal bentrok dan catat pembayaran", "Buka percakapan pelanggan melalui WhatsApp dan tambahkan jadwal ke Google Calendar"] },
  { no: "06", title: "Event dan diskon", intro: "Pemilik dapat menyiapkan kampanye promosi dari panel usaha.", items: ["Buat event dengan nama dan kode promo", "Atur persentase diskon dan periode WIB", "Aktifkan, nonaktifkan, atau hapus event", "Penerapan kode promo pada checkout akun nyata masih dalam tahap integrasi"] },
  { no: "07", title: "Integrasi dan pengembangan", intro: "Kasira menyiapkan koneksi yang jelas status dan kebutuhan konfigurasinya.", items: ["Jenis usaha retail dan rental dapat dipilih dari pengaturan", "Data operasional dipisahkan per usaha dengan pembatasan akses", "WhatsApp dan Google Calendar tersedia sebagai aksi dari booking rental", "Payment gateway otomatis memerlukan penyedia dan kredensial resmi", "Koneksi hanya akan ditampilkan aktif setelah benar-benar diuji"] },
];

export default function FeaturesPage() {
  return <main className="min-h-screen bg-[#f8f1e5] text-[#202b25]">
    <header className="mx-auto flex max-w-6xl items-center justify-between px-5 py-6 sm:px-8">
      <Link href="/" className="text-2xl font-extrabold tracking-[-.07em] text-[#123d2e]">kasira<span className="text-[#4f8d24]">.</span></Link>
      <nav className="flex items-center gap-4 text-xs font-bold sm:gap-7 sm:text-sm"><Link href="/fitur" aria-current="page" className="text-[#4f8d24]">Fitur</Link><Link href="/harga" className="hover:text-[#4f8d24]">Harga</Link><Link href="/kontak" className="hover:text-[#4f8d24]">Kontak</Link><Link href="/login" className="hidden sm:inline">Masuk</Link><Link href="/daftar" className="rounded-full bg-[#b7f000] px-4 py-2.5 text-[#172b0d]">Mulai gratis</Link></nav>
    </header>
    <section className="bg-[#102608] px-5 py-20 text-[#f6f7e9] sm:px-8 sm:py-28">
      <div className="mx-auto max-w-6xl"><p className="text-[10px] font-extrabold uppercase tracking-[.22em] text-[#b7f000]">Fitur Kasira</p><h1 className="mt-6 max-w-3xl text-5xl font-extrabold leading-[1.02] tracking-[-.07em] sm:text-7xl">Pekerjaan usaha, dari awal sampai akhir hari.</h1><p className="mt-7 max-w-xl text-sm leading-7 text-[#c1cbb7] sm:text-base">Bukan sekadar mencatat penjualan. Kasira membantu merapikan alur transaksi, persediaan, shift, dan pemantauan usaha.</p><Link href="/demo" className="mt-9 inline-flex rounded-full bg-[#b7f000] px-6 py-3.5 text-sm font-extrabold text-[#172b0d]">Lihat langsung di demo ↗</Link></div>
    </section>
    <section className="mx-auto max-w-6xl px-5 py-16 sm:px-8 sm:py-24">
      <div className="grid gap-12 md:grid-cols-2">
        {groups.map(g=><article key={g.no} className="border-t border-[#d9dfd5] pt-6"><span className="text-xs font-extrabold tracking-[.18em] text-[#4f8d24]">{g.no}</span><h2 className="mt-5 text-3xl font-extrabold tracking-[-.055em] text-[#183b30]">{g.title}</h2><p className="mt-3 max-w-md text-sm leading-7 text-[#6d796f]">{g.intro}</p><ul className="mt-6 space-y-3">{g.items.map(item=><li key={item} className="flex gap-3 text-sm text-[#405247]"><span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-[#b7f000] ring-1 ring-[#4f8d24]/30"/>{item}</li>)}</ul></article>)}
      </div>
    </section>
    <section className="bg-[#0b4f3f] px-5 py-16 text-center text-[#fbf3e7] sm:px-8"><p className="text-xs font-bold uppercase tracking-[.2em] text-[#b7f000]">Mulai dari yang sederhana</p><h2 className="mx-auto mt-4 max-w-2xl text-3xl font-extrabold tracking-[-.055em] sm:text-5xl">Coba alur Kasira sebelum memakainya dalam operasional usaha.</h2><Link href="/demo" className="mt-8 inline-flex rounded-full bg-[#b7f000] px-6 py-3 text-sm font-extrabold text-[#172b0d]">Jelajahi demo</Link></section>
    <footer className="bg-[#142d23] px-5 py-8 text-xs text-white/60 sm:px-8"><div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4"><Link href="/" className="text-lg font-extrabold text-white">kasira<span className="text-[#b7f000]">.</span></Link><div className="flex gap-5"><Link href="/fitur">Fitur</Link><Link href="/harga">Harga</Link><Link href="/kontak">Kontak</Link></div><span>© {new Date().getFullYear()} Kasira</span></div></footer>
  </main>;
}
