import Link from "next/link";
import { rupiah } from "@/lib/format";

const features = [
  {
    title: "Transaksi di meja kasir",
    desc: "Pilih barang, hitung total, dan cetak struk. Bisa dipakai di HP, tablet, atau laptop.",
  },
  {
    title: "Scan barcode",
    desc: "Arahkan scanner ke barcode, barang langsung masuk keranjang tanpa mengetik.",
  },
  {
    title: "Diskon dan harga khusus",
    desc: "Atur harga jual per barang. Perubahan harga langsung berlaku di kasir.",
  },
  {
    title: "Pembayaran dan kembalian",
    desc: "Tunai, transfer, atau QRIS. Kembalian dihitung otomatis.",
  },
  {
    title: "Struk dan nota",
    desc: "Setiap transaksi punya struk yang tersimpan, bisa dicari kembali kapan saja.",
  },
  {
    title: "Tutup shift",
    desc: "Lihat total penjualan per hari dan per kasir sebelum toko ditutup.",
  },
];

const plans = [
  {
    name: "Gratis",
    price: 0,
    desc: "Untuk toko yang baru mulai dan ingin mencoba dulu.",
    items: ["1 kasir", "Sampai 100 produk", "Laporan harian", "Riwayat 30 hari"],
    cta: "Mulai gratis",
  },
  {
    name: "Toko",
    price: 149000,
    desc: "Untuk toko dengan barang banyak dan kasir lebih dari satu.",
    items: ["Kasir tanpa batas", "Produk tanpa batas", "Laporan lengkap", "Riwayat tanpa batas", "Ekspor ke Excel"],
    cta: "Coba 14 hari",
    highlight: true,
  },
  {
    name: "Multi-cabang",
    price: 349000,
    desc: "Untuk pemilik yang punya lebih dari satu toko.",
    items: ["Semua fitur Toko", "Sampai 5 cabang", "Stok antar cabang", "Akses sesuai peran"],
    cta: "Hubungi kami",
  },
];

const faqs = [
  {
    q: "Kalau ganti paket, apakah data hilang?",
    a: "Tidak. Semua produk, stok, dan riwayat tetap ada saat paket diganti.",
  },
  {
    q: "Ada biaya di luar langganan?",
    a: "Tidak ada biaya tambahan. Harga paket sudah termasuk pajak penggunaan aplikasi.",
  },
  {
    q: "Bisa bayar bulanan atau tahunan?",
    a: "Bisa keduanya. Tahunan mendapat potongan dua bulan.",
  },
  {
    q: "Paket gratis ada batas waktunya?",
    a: "Tidak. Paket gratis bisa dipakai selamanya dengan batas fitur yang tertera.",
  },
];

export default function Home() {
  return (
    <div className="min-h-screen">
      <header className="mx-auto flex max-w-5xl items-center justify-between px-5 py-5">
        <span className="text-xl font-semibold text-forest">Kasira</span>
        <nav className="flex items-center gap-5 text-sm">
          <a href="#fitur" className="hidden text-ink/70 hover:text-ink sm:inline">Fitur</a>
          <Link href="/demo" className="font-semibold text-forest hover:underline">Lihat Demo</Link>
          <a href="#harga" className="hidden text-ink/70 hover:text-ink sm:inline">Harga</a>
          <a href="#tanya" className="hidden text-ink/70 hover:text-ink sm:inline">Tanya</a>
          <Link href="/login" className="text-ink/70 hover:text-ink">Masuk</Link>
          <Link href="/daftar" className="rounded-full bg-forest px-4 py-2 text-white hover:bg-forest/90">
            Coba gratis
          </Link>
        </nav>
      </header>

      <section className="mx-auto max-w-3xl px-5 pb-16 pt-14 text-center">
        <p className="mx-auto inline-block rounded-full bg-sage px-3 py-1 text-xs font-medium uppercase tracking-wide text-forest">
          Untuk toko retail, dari kelontong sampai minimarket
        </p>
        <h1 className="mt-6 text-4xl font-semibold leading-tight tracking-tight sm:text-5xl">
          Kasir, stok, dan laporan toko dalam satu aplikasi
        </h1>
        <p className="mx-auto mt-5 max-w-xl text-base text-ink/70">
          Jalankan transaksi dari HP atau laptop. Stok berkurang otomatis di setiap penjualan,
          dan laporan harian siap saat toko tutup.
        </p>
        <div className="mt-8 flex flex-col items-center gap-3">
          <div className="flex flex-wrap items-center justify-center gap-3">
            <Link href="/daftar" className="rounded-full bg-forest px-6 py-3 font-medium text-white hover:bg-forest/90">Coba gratis</Link>
            <Link href="/demo" className="rounded-full border border-forest px-6 py-3 font-medium text-forest hover:bg-sage">Coba Demo Interaktif</Link>
          </div>
          <a href="#fitur" className="text-sm text-forest underline underline-offset-4">Lihat fitur</a>
          <p className="text-xs text-ink/50">Tanpa kartu kredit. Mulai dalam satu menit.</p>
        </div>
      </section>

      <section id="fitur" className="mx-auto max-w-5xl px-5 py-16">
        <h2 className="max-w-md text-3xl font-semibold leading-tight tracking-tight">
          Semua yang dikerjakan kasir, ada di satu layar
        </h2>
        <p className="mt-3 max-w-md text-ink/70">
          Enam pekerjaan yang paling sering dilakukan setiap hari di toko, tanpa pindah aplikasi.
        </p>
        <div className="mt-10 grid gap-x-10 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
          {features.map((f) => (
            <div key={f.title}>
              <div className="mb-4 h-9 w-9 rounded-lg bg-sage" />
              <h3 className="font-semibold">{f.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-ink/70">{f.desc}</p>
            </div>
          ))}
        </div>
      </section>

      <section id="harga" className="mx-auto max-w-5xl px-5 py-16">
        <h2 className="text-3xl font-semibold tracking-tight">Harga yang mengikuti ukuran toko</h2>
        <p className="mt-3 max-w-xl text-ink/70">
          Bayar per toko, bukan per kasir. Paket gratis tetap bisa dipakai selamanya.
        </p>
        <div className="mt-10 grid gap-5 md:grid-cols-3">
          {plans.map((p) => (
            <div
              key={p.name}
              className={`flex flex-col rounded-2xl border p-6 ${
                p.highlight ? "border-forest bg-white" : "border-forest/10 bg-sand/60"
              }`}
            >
              <h3 className="font-semibold">{p.name}</h3>
              <p className="mt-1 text-sm text-ink/70">{p.desc}</p>
              <p className="mt-5 text-3xl font-semibold">
                {p.price === 0 ? "Gratis" : rupiah(p.price)}
                {p.price > 0 && <span className="text-sm font-normal text-ink/60"> /bulan</span>}
              </p>
              <ul className="mt-5 flex-1 space-y-2 text-sm">
                {p.items.map((it) => (
                  <li key={it} className="flex gap-2">
                    <span className="text-forest">•</span>
                    {it}
                  </li>
                ))}
              </ul>
              <Link
                href="/daftar"
                className={`mt-6 rounded-full py-2.5 text-center text-sm font-medium ${
                  p.highlight ? "bg-forest text-white" : "border border-forest text-forest"
                }`}
              >
                {p.cta}
              </Link>
            </div>
          ))}
        </div>
      </section>

      <section id="tanya" className="mx-auto max-w-3xl px-5 py-16">
        <h2 className="text-3xl font-semibold tracking-tight">Yang biasanya ditanyakan</h2>
        <div className="mt-8 divide-y divide-forest/10 border-y border-forest/10">
          {faqs.map((f) => (
            <details key={f.q} className="group py-4">
              <summary className="flex cursor-pointer list-none items-center justify-between font-medium">
                {f.q}
                <span className="text-forest transition group-open:rotate-45">+</span>
              </summary>
              <p className="mt-3 text-sm leading-relaxed text-ink/70">{f.a}</p>
            </details>
          ))}
        </div>
      </section>

      <section className="bg-forest px-5 py-20 text-center text-white">
        <h2 className="mx-auto max-w-md text-3xl font-semibold tracking-tight">
          Siap mencoba kasir baru di toko Anda?
        </h2>
        <p className="mx-auto mt-4 max-w-md text-sm text-white/70">
          Buat akun, tambahkan barang, dan lakukan transaksi pertama hari ini.
        </p>
        <Link href="/daftar" className="mt-8 inline-block rounded-full bg-white px-6 py-3 font-medium text-forest">
          Mulai gratis
        </Link>
      </section>

      <footer className="bg-ink px-5 py-10 text-white/80">
        <div className="mx-auto flex max-w-5xl flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
          <span className="text-lg font-semibold text-white">Kasira</span>
          <nav className="flex gap-6 text-sm">
            <a href="#fitur">Fitur</a>
            <a href="#harga">Harga</a>
            <a href="#tanya">Tanya</a>
          </nav>
        </div>
        <p className="mx-auto mt-8 max-w-5xl border-t border-white/10 pt-6 text-xs text-white/50">
          Kasira. Aplikasi kasir untuk toko di Indonesia.
        </p>
      </footer>
    </div>
  );
}
