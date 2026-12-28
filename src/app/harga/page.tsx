import Link from "next/link";
import type { Metadata } from "next";
import { rupiah } from "@/lib/format";

export const metadata: Metadata = {
  title: "Harga Kasira",
  description: "Pilih paket Kasira sesuai ukuran dan kebutuhan operasional usaha.",
};

const plans: { name: string; price: number; description: string; limits: string[]; featured: boolean; href?: string; cta: string; available?: boolean }[] = [
  { name: "Gratis", price: 0, description: "Mulai dengan trial Multi-cabang 14 hari, lalu lanjutkan Gratis tanpa batas waktu.", limits: ["1 kasir", "1 cabang", "Maksimal 300 transaksi per bulan"], featured: false, href: "/daftar", cta: "Mulai gratis" },
  { name: "Toko", price: 149000, description: "Untuk usaha dengan aktivitas harian yang terus berjalan.", limits: ["Kasir tanpa batas", "1 cabang", "Operasional usaha dan laporan"], featured: true, href: "/kontak", cta: "Ajukan aktivasi" },
  { name: "Multi-cabang", price: 349000, description: "Kelola beberapa lokasi dalam satu akun dengan stok dan laporan yang terhubung.", limits: ["Hingga 5 cabang", "Transfer stok antar cabang", "Laporan konsolidasi dan rincian per cabang"], featured: false, href: "/kontak", cta: "Ajukan aktivasi" },
];

const questions = [
  ["Bagaimana cara kerja trial 14 hari?", "Setiap akun pemilik usaha baru mendapat akses penuh paket Multi-cabang selama 14 hari. Tidak perlu kartu pembayaran dan tidak ada tagihan otomatis. Setelah trial berakhir, akun kembali ke batas paket Gratis."],
  ["Apa yang terjadi pada data dan cabang setelah trial?", "Data, produk, stok, staf, dan riwayat transaksi tidak dihapus. Cabang utama tetap berjalan sesuai batas Gratis. Cabang tambahan dan penugasannya dinonaktifkan; kasir di atas batas Gratis juga dinonaktifkan sementara. Upgrade Toko memulihkan akun kasir, sedangkan upgrade Multi-cabang memulihkan cabang dan penugasannya."],
  ["Apakah paket Gratis punya batas waktu?", "Tidak. Setelah trial selesai, paket Gratis dapat digunakan tanpa batas waktu selama penggunaan masih sesuai dengan batas paket."],
  ["Apa yang terjadi jika usaha berkembang?", "Paket dapat disesuaikan dengan kebutuhan jumlah kasir dan cabang. Data operasional tetap mengikuti ketentuan akun."],
  ["Apakah ada biaya transaksi otomatis?", "Kasira mencatat metode pembayaran yang diterima toko. Paket ini tidak menyertakan payment gateway otomatis."],
];

export default function PricingPage() {
  return <main className="min-h-screen bg-[#f8f1e5] text-[#202b25]">
    <header className="mx-auto flex max-w-6xl items-center justify-between px-5 py-6 sm:px-8">
      <Link href="/" className="text-2xl font-extrabold tracking-[-.07em] text-[#123d2e]">kasira<span className="text-[#4f8d24]">.</span></Link>
      <nav className="flex items-center gap-4 text-xs font-bold sm:gap-7 sm:text-sm"><Link href="/fitur" className="hover:text-[#4f8d24]">Fitur</Link><Link href="/harga" aria-current="page" className="text-[#4f8d24]">Harga</Link><Link href="/kontak" className="hover:text-[#4f8d24]">Kontak</Link><Link href="/login" className="hidden sm:inline">Masuk</Link><Link href="/daftar" className="rounded-full bg-[#b7f000] px-4 py-2.5 text-[#172b0d]">Mulai gratis</Link></nav>
    </header>
    <section className="bg-[#102608] px-5 py-20 text-center text-[#f6f7e9] sm:px-8 sm:py-24"><p className="text-[10px] font-extrabold uppercase tracking-[.22em] text-[#b7f000]">Paket penggunaan</p><h1 className="mt-5 text-5xl font-extrabold tracking-[-.07em] sm:text-7xl">Harga mengikuti skala usaha.</h1><p className="mx-auto mt-6 max-w-xl text-sm leading-7 text-[#c1cbb7]">Coba seluruh fitur Multi-cabang selama 14 hari. Tanpa kartu pembayaran, tanpa tagihan otomatis. Setelahnya, akun berlanjut ke paket Gratis.</p></section>
    <section className="mx-auto max-w-6xl px-5 py-16 sm:px-8 sm:py-24"><div className="mb-8 rounded-2xl border border-[#cdd9c5] bg-[#eff5e8] p-5 text-sm leading-7 text-[#405247]"><strong className="text-[#183b30]">Trial Multi-cabang 14 hari untuk pemilik baru.</strong> Semua fitur paket Multi-cabang terbuka selama masa uji coba. Setelah berakhir, akun kembali ke Gratis. Tidak ada pembayaran otomatis dan data usaha tetap tersimpan.</div><div className="grid gap-4 md:grid-cols-3">{plans.map(plan=><article key={plan.name} className={`flex flex-col rounded-[26px] border p-7 ${plan.featured?"border-[#0b4f3f] bg-[#f1e2c8] shadow-[0_20px_60px_rgba(20,45,35,.10)]":"border-[#e0d6c6] bg-[#fffaf1]"}`}><div className="flex items-center justify-between"><h2 className="text-xl font-extrabold text-[#183b30]">{plan.name}</h2>{plan.featured&&<span className="rounded-full bg-[#b7f000] px-3 py-1 text-[10px] font-extrabold text-[#172b0d]">Banyak dipilih</span>}</div><p className="mt-3 min-h-12 text-sm leading-6 text-[#6d796f]">{plan.description}</p><p className="mt-7 text-3xl font-extrabold tracking-[-.06em] text-[#183b30]">{plan.price===0?"Gratis":rupiah(plan.price)}{plan.price>0&&<span className="ml-1 text-xs font-semibold tracking-normal text-[#7b857c]">/ bulan</span>}</p><ul className="mt-7 flex-1 space-y-4 border-t border-[#d9d1c4] pt-6 text-sm text-[#405247]">{plan.limits.map(limit=><li key={limit} className="flex gap-3"><span className="text-[#4f8d24]">✓</span>{limit}</li>)}</ul>{plan.available === false ? <span aria-disabled="true" className="mt-8 cursor-not-allowed rounded-full border border-[#d8d1c4] px-5 py-3 text-center text-sm font-bold text-[#8b8a7d]">{plan.cta}</span> : <Link href={plan.href ?? "/kontak"} className={`mt-8 rounded-full px-5 py-3 text-center text-sm font-extrabold ${plan.featured?"bg-[#0b4f3f] text-white":"border border-[#b8c5b8] text-[#174b3b]"}`}>{plan.cta}</Link>}</article>)}</div></section>
    <section className="border-y border-[#e0d6c6] bg-[#f2e8d8] px-5 py-16 sm:px-8"><div className="mx-auto max-w-4xl"><p className="text-[10px] font-extrabold uppercase tracking-[.2em] text-[#4f8d24]">Yang sering ditanyakan</p><h2 className="mt-4 text-3xl font-extrabold tracking-[-.05em] text-[#183b30]">Sebelum memilih paket.</h2><div className="mt-8 divide-y divide-[#d8cdbd] border-y border-[#d8cdbd]">{questions.map(([q,a])=><details key={q} className="py-5"><summary className="cursor-pointer text-sm font-bold text-[#33483a]">{q}</summary><p className="mt-3 max-w-2xl text-sm leading-7 text-[#6d796f]">{a}</p></details>)}</div></div></section>
    <footer className="bg-[#142d23] px-5 py-8 text-xs text-white/60 sm:px-8"><div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4"><Link href="/" className="text-lg font-extrabold text-white">kasira<span className="text-[#b7f000]">.</span></Link><div className="flex gap-5"><Link href="/fitur">Fitur</Link><Link href="/harga">Harga</Link><Link href="/kontak">Kontak</Link></div><span>© {new Date().getFullYear()} Kasira</span></div></footer>
  </main>;
}
