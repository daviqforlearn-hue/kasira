import Link from "next/link";
import { rupiah } from "@/lib/format";

const features = [
  { number: "01", title: "Kasir yang gesit", desc: "Cari barang, susun keranjang, dan selesaikan pembayaran dengan alur yang ringkas." },
  { number: "02", title: "Stok selalu tercatat", desc: "Setiap penjualan dan penyesuaian stok masuk ke riwayat, jadi angka persediaan lebih mudah ditelusuri." },
  { number: "03", title: "Pembayaran fleksibel", desc: "Catat pembayaran tunai, transfer, dan QRIS. Kembalian tunai dihitung otomatis." },
  { number: "04", title: "Laporan yang terbaca", desc: "Pantau omzet, produk terlaris, aktivitas kasir, dan posisi kas dari satu tempat." },
  { number: "05", title: "Tim dengan akses berbeda", desc: "Pisahkan pekerjaan pemilik, admin, dan kasir sesuai tanggung jawab masing-masing." },
  { number: "06", title: "Struk siap dicetak", desc: "Simpan transaksi dan cetak ulang nota saat pelanggan membutuhkannya." },
];

const plans: { name: string; price: number; desc: string; items: string[]; cta: string; href?: string; highlight?: boolean; available?: boolean }[] = [
  { name: "Gratis", price: 0, desc: "Untuk mulai mengelola satu usaha.", items: ["1 kasir", "1 cabang", "300 transaksi per bulan"], cta: "Mulai gratis", href: "/daftar" },
  { name: "Toko", price: 149000, desc: "Untuk usaha dengan aktivitas harian yang terus berjalan.", items: ["Kasir tanpa batas", "1 cabang", "Fitur operasional usaha"], cta: "Ajukan aktivasi", href: "/kontak", highlight: true },
  { name: "Multi-cabang", price: 349000, desc: "Kelola beberapa lokasi dalam satu akun dengan stok dan laporan yang terhubung.", items: ["Hingga 5 cabang", "Transfer stok antar cabang", "Laporan konsolidasi per cabang"], cta: "Ajukan aktivasi", href: "/kontak" },
];

const faqs = [
  { q: "Kalau ganti paket, apakah data hilang?", a: "Tidak. Produk, stok, dan riwayat transaksi tetap tersimpan saat paket diganti." },
  { q: "Ada biaya di luar langganan?", a: "Harga paket yang ditampilkan merupakan biaya penggunaan aplikasi. Biaya layanan pihak ketiga, jika ada, mengikuti ketentuan penyedianya." },
  { q: "Bisa bayar bulanan atau tahunan?", a: "Pilihan periode langganan akan mengikuti paket yang tersedia saat aktivasi." },
  { q: "Paket gratis ada batas waktunya?", a: "Paket gratis dapat digunakan tanpa batas waktu selama masih sesuai dengan batas fitur paket." },
];

function ArrowUpRight() {
  return <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" className="h-4 w-4"><path d="M5 15 15 5M6 5h9v9" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}

function Check() {
  return <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" className="h-4 w-4 shrink-0"><path d="m4 10 4 4 8-8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}

export default function Home() {
  return (
    <main className="kasira-home min-h-screen overflow-hidden bg-[#f8f1e5] text-[#202b25]">
      <header className="relative z-10 mx-auto flex max-w-[1240px] items-center justify-between rounded-full border border-white/10 bg-[#10260d]/75 px-5 py-3 shadow-[0_12px_50px_rgba(0,0,0,.18)] backdrop-blur-xl sm:mt-4 sm:px-8 lg:px-10">
        <Link href="/" aria-label="Kasira beranda" className="flex items-center gap-3">
          <span className="grid h-10 w-10 place-items-center rounded-2xl bg-[#b7f000] text-sm font-black tracking-tight text-[#18320b]">K.</span>
          <span className="text-[21px] font-extrabold tracking-[-0.06em] text-white">kasira<span className="text-[#b7f000]">.</span></span>
        </Link>
        <nav aria-label="Navigasi utama" className="hidden items-center gap-8 text-[13px] font-semibold text-[#d0ddc2] md:flex">
          <Link href="/fitur" className="transition hover:text-white">Fitur</Link>
          <Link href="/harga" className="transition hover:text-white">Harga</Link>
          <Link href="/kontak" className="transition hover:text-white">Kontak</Link>
        </nav>
        <div className="flex items-center gap-2 sm:gap-4">
          <Link href="/demo" className="hidden text-[13px] font-bold text-[#d0ddc2] transition hover:text-[#b7f000] sm:inline-flex">Lihat demo</Link>
          <Link href="/login" className="hidden text-[13px] font-semibold text-[#d0ddc2] hover:text-white sm:inline-flex">Masuk</Link>
          <Link href="/daftar" className="inline-flex items-center gap-2 rounded-full bg-[#b7f000] px-4 py-2.5 text-[12px] font-extrabold text-[#172b0d] shadow-[0_5px_22px_rgba(183,240,0,.18)] transition hover:-translate-y-0.5 hover:bg-[#c9ff25] sm:px-5 sm:text-[13px]">Mulai gratis <ArrowUpRight /></Link>
        </div>
      </header>
      <nav aria-label="Navigasi ringkas" className="mx-auto flex max-w-[1240px] gap-5 overflow-x-auto px-6 py-3 text-xs font-bold text-[#31533c] md:hidden">
        <Link href="/fitur" className="whitespace-nowrap">Fitur</Link>
        <Link href="/harga" className="whitespace-nowrap">Harga</Link>
        <Link href="/kontak" className="whitespace-nowrap">Kontak</Link>
        <Link href="/demo" className="whitespace-nowrap">Demo</Link>
        <Link href="/login" className="whitespace-nowrap">Masuk</Link>
      </nav>

      <section className="relative mx-auto grid max-w-[1240px] items-center gap-14 rounded-[32px] bg-[#102608] px-5 pb-20 pt-12 text-[#f6f7e9] sm:px-8 sm:pt-16 lg:grid-cols-[.92fr_1.08fr] lg:gap-10 lg:px-10 lg:pb-28 lg:pt-20">
        <div className="pointer-events-none absolute -left-48 top-8 h-[460px] w-[460px] rounded-full bg-[#4c7410]/35 blur-3xl" />
        <div className="relative z-[1]">
          <div className="mb-7 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.06] px-3.5 py-2 text-[10px] font-bold uppercase tracking-[.17em] text-[#b9c7a8] sm:text-[11px]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#b7f000]" /> Platform operasional usaha
          </div>
          <h1 className="max-w-[660px] text-[clamp(2.8rem,6vw,5.3rem)] font-extrabold leading-[.99] tracking-[-.075em] text-[#f6f7e9]">
            Operasional usaha,<br /><span className="font-medium italic text-[#b7f000]">lebih tertata.</span>
          </h1>
          <p className="mt-7 max-w-[490px] text-[15px] leading-7 text-[#c1cbb7] sm:text-[16px]">
            Kelola penjualan retail atau booking rental dalam satu ruang kerja. Atur produk, aset, pelanggan, transaksi, dan tim sesuai kebutuhan operasional usaha.
          </p>
          <div className="mt-9 flex flex-col gap-3 sm:flex-row sm:items-center">
            <Link href="/daftar" className="inline-flex items-center justify-center gap-3 rounded-full bg-[#b7f000] px-7 py-4 text-[13px] font-extrabold text-[#172b0d] shadow-[0_12px_28px_rgba(183,240,0,.16)] transition hover:-translate-y-1 hover:bg-[#c9ff25]">Buat akun Kasira <ArrowUpRight /></Link>
            <Link href="/demo" className="inline-flex items-center justify-center gap-2 rounded-full border border-white/20 bg-white/[0.06] px-7 py-4 text-[13px] font-bold text-white transition hover:border-[#b7f000] hover:bg-white/10">Jelajahi demo <span aria-hidden="true">↗</span></Link>
          </div>
          <div className="mt-9 flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-white/15 pt-5 text-[11px] font-medium text-[#aebca1]">
            <span className="flex items-center gap-2"><Check /> Bisa dibuka dari HP atau laptop</span>
            <span className="flex items-center gap-2"><Check /> Paket gratis: 1 kasir dan 1 cabang</span>
          </div>
        </div>

        <div className="relative z-[1] mx-auto w-full max-w-[620px] lg:ml-auto">
          <div className="absolute -right-7 -top-8 h-36 w-36 rounded-full border border-[#b7f000]/20" />
          <div className="absolute -bottom-8 -left-8 h-28 w-28 rounded-full bg-[#b7f000]/10" />
          <div className="relative rounded-[28px] border border-white/15 bg-[#142b0d] p-3 shadow-[0_30px_90px_rgba(0,0,0,.42)] sm:rounded-[34px] sm:p-4">
            <div className="flex items-center justify-between border-b border-white/10 px-3 pb-4 pt-2">
              <div className="flex items-center gap-2.5"><span className="grid h-8 w-8 place-items-center rounded-xl bg-[#b7f000] text-[10px] font-black text-[#172b0d]">K.</span><div><p className="text-[11px] font-extrabold tracking-tight text-[#f0f5e8]">Kasira workspace</p><p className="text-[9px] text-[#9eae8e]">Usaha Contoh · Operasional utama</p></div></div>
              <span className="rounded-full bg-[#263f13] px-3 py-1.5 text-[9px] font-bold text-[#c9e89a]">● Ringkasan hari ini</span>
            </div>
            <div className="grid grid-cols-2 gap-2.5 p-2 pt-4 sm:gap-3 sm:p-3">
              <div className="rounded-2xl bg-[#203b11] p-4 sm:p-5"><p className="text-[9px] font-semibold uppercase tracking-[.12em] text-[#9eae8e]">Penjualan hari ini</p><p className="mt-2 text-[clamp(1.2rem,3vw,1.8rem)] font-extrabold tracking-[-.06em] text-[#f0f5e8]">Rp 2,48 jt</p><p className="mt-1 text-[9px] text-[#a8ba92]">Ilustrasi dashboard</p></div>
              <div className="rounded-2xl bg-[#203b11] p-4 sm:p-5"><p className="text-[9px] font-semibold uppercase tracking-[.12em] text-[#9eae8e]">Transaksi</p><p className="mt-2 text-[clamp(1.2rem,3vw,1.8rem)] font-extrabold tracking-[-.06em] text-[#f0f5e8]">38</p><p className="mt-1 text-[9px] text-[#a8ba92]">Hari ini</p></div>
              <div className="col-span-2 rounded-2xl border border-white/10 p-4 sm:p-5">
                <div className="flex items-center justify-between"><div><p className="text-[11px] font-bold text-[#f0f5e8]">Aktivitas penjualan</p><p className="mt-1 text-[9px] text-[#9eae8e]">Contoh visual, bukan data usaha</p></div><span className="rounded-lg bg-[#263f13] px-2.5 py-1.5 text-[9px] font-bold text-[#c9e89a]">7 hari</span></div>
                <div className="mt-5 flex h-[112px] items-end gap-2 sm:gap-3">
                  {[38,58,45,78,54,92,68].map((h,i)=><div key={i} className="flex h-full flex-1 items-end"><div className={`w-full rounded-t-md ${i===5?"bg-[#b7f000]":"bg-[#55713a]"}`} style={{height:`${h}%`}} /></div>)}
                </div>
                <div className="mt-2 flex justify-between text-[8px] font-medium text-[#9eae8e]"><span>Sen</span><span>Sel</span><span>Rab</span><span>Kam</span><span>Jum</span><span>Sab</span><span>Min</span></div>
              </div>
              <div className="col-span-2 flex items-center justify-between rounded-2xl bg-[#b7f000] px-4 py-4 text-[#172b0d] sm:px-5">
                <div><p className="text-[10px] font-semibold text-[#31491f]">Satu ruang untuk operasional</p><p className="mt-1 text-[13px] font-bold">Penjualan · Booking · Laporan</p></div>
                <span className="grid h-9 w-9 place-items-center rounded-full border border-[#172b0d]/20 text-lg">↗</span>
              </div>
            </div>
          </div>
          <p className="mt-4 text-center text-[9px] font-medium tracking-wide text-[#9eae8e]">GAMBARAN ANTARMUKA · DATA ILUSTRASI</p>
        </div>
      </section>

      <section className="border-y border-[#e3e4da] bg-[#f5ead8]">
        <div className="mx-auto grid max-w-[1240px] grid-cols-2 gap-6 px-5 py-7 sm:px-8 md:grid-cols-4 lg:px-10">
          {[["01","Penjualan"],["02","Persediaan"],["03","Tim operasional"],["04","Laporan"]].map(([n,t])=><div key={n} className="flex items-center gap-3"><span className="text-[10px] font-bold tracking-widest text-[#4f8d24]">{n}</span><span className="text-[12px] font-bold text-[#505b53]">{t}</span></div>)}
        </div>
      </section>

      <section id="fitur" className="mx-auto max-w-[1240px] px-5 py-20 sm:px-8 lg:px-10 lg:py-28">
        <div className="grid gap-8 lg:grid-cols-[.75fr_1.25fr] lg:gap-20">
          <div><p className="text-[10px] font-extrabold uppercase tracking-[.2em] text-[#4f8d24]">Dirancang untuk berbagai jenis usaha</p><h2 className="mt-5 max-w-md text-4xl font-extrabold leading-[1.05] tracking-[-.065em] text-[#183b30] sm:text-5xl">Pekerjaan harian, tanpa banyak pindah layar.</h2><p className="mt-5 max-w-sm text-[14px] leading-7 text-[#6d796f]">Kasira menyatukan pekerjaan yang biasanya tersebar: mencatat penjualan, menjaga stok, dan memahami hasil usaha.</p></div>
          <div className="grid gap-x-8 sm:grid-cols-2">
            {features.map((f)=><article key={f.number} className="border-t border-[#d9dfd5] py-6"><span className="text-[10px] font-bold tracking-[.15em] text-[#4f8d24]">{f.number}</span><h3 className="mt-4 text-[17px] font-extrabold tracking-[-.035em] text-[#35463b]">{f.title}</h3><p className="mt-2 text-[12px] leading-6 text-[#758077]">{f.desc}</p></article>)}
          </div>
        </div>
      </section>

      <section className="bg-[#0b4f3f] px-5 py-20 text-[#fbf3e7] sm:px-8 lg:py-24">
        <div className="mx-auto grid max-w-[1240px] gap-10 lg:grid-cols-[1fr_auto] lg:items-end lg:px-2">
          <div><p className="text-[10px] font-bold uppercase tracking-[.2em] text-[#b7f000]">Coba sebelum memutuskan</p><h2 className="mt-5 max-w-2xl text-4xl font-extrabold leading-[1.05] tracking-[-.065em] sm:text-5xl">Lihat cara kerja Kasira dari tiga sisi.</h2><p className="mt-5 max-w-xl text-[13px] leading-7 text-[#c1cbb7]">Masuk ke simulasi sebagai pemilik, staf kasir, atau pelanggan. Coba alurnya tanpa mengubah data usaha sungguhan.</p></div>
          <Link href="/demo" className="inline-flex w-fit items-center gap-3 rounded-full bg-[#f2eee2] px-6 py-3.5 text-[12px] font-extrabold text-[#183b30] transition hover:-translate-y-1 hover:bg-white">Buka demo interaktif <ArrowUpRight /></Link>
        </div>
      </section>

      <section id="harga" className="mx-auto max-w-[1240px] px-5 py-20 sm:px-8 lg:px-10 lg:py-28">
        <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-end"><div><p className="text-[10px] font-extrabold uppercase tracking-[.2em] text-[#4f8d24]">Pilih sesuai kebutuhan</p><h2 className="mt-4 text-4xl font-extrabold tracking-[-.065em] text-[#183b30]">Harga yang jelas.</h2></div><p className="max-w-sm text-[12px] leading-6 text-[#758077]">Mulai dari kebutuhan dasar, lalu sesuaikan ketika operasional usaha berkembang.</p></div>
        <div className="mt-10 grid gap-4 md:grid-cols-3">
          {plans.map((p)=><article key={p.name} className={`flex flex-col rounded-[24px] border p-6 sm:p-7 ${p.highlight?"border-[#174b38] bg-[#f3e5cc] shadow-[0_18px_50px_rgba(32,57,39,.08)]":"border-[#e0e2d8] bg-white/55"}`}>
            <div className="flex items-center justify-between"><h3 className="text-[15px] font-extrabold text-[#174b3b]">{p.name}</h3>{p.highlight&&<span className="rounded-full bg-[#0b4f3f] px-3 py-1 text-[9px] font-bold uppercase tracking-wider text-white">Pilihan populer</span>}</div>
            <p className="mt-2 min-h-10 text-[11px] leading-5 text-[#7b857c]">{p.desc}</p>
            <p className="mt-6 text-3xl font-extrabold tracking-[-.06em] text-[#183b30]">{p.price===0?"Gratis":rupiah(p.price)}{p.price>0&&<span className="ml-1 text-[10px] font-semibold tracking-normal text-[#879188]">/ bulan</span>}</p>
            <ul className="mt-7 flex-1 space-y-3 border-t border-[#dce1d8] pt-6 text-[11px] font-medium text-[#56645a]">{p.items.map(it=><li key={it} className="flex items-center gap-2.5"><span className="text-[#4f8d24]"><Check /></span>{it}</li>)}</ul>
            {p.available === false ? <span aria-disabled="true" className="mt-8 inline-flex cursor-not-allowed items-center justify-center rounded-full border border-[#d8d1c4] px-5 py-3 text-[11px] font-bold text-[#8b8a7d]">{p.cta}</span> : <Link href={p.href ?? "/kontak"} className={`mt-8 inline-flex items-center justify-center gap-2 rounded-full px-5 py-3 text-[11px] font-extrabold transition hover:-translate-y-0.5 ${p.highlight?"bg-[#0b4f3f] text-white hover:bg-[#073e32]":"border border-[#cbd4c9] text-[#174b3b] hover:border-[#174b38]"}`}>{p.cta} <ArrowUpRight /></Link>}
          </article>)}
        </div>
      </section>

      <section id="tanya" className="border-t border-[#e0e2d8] bg-[#f5ead8] px-5 py-20 sm:px-8 lg:py-24">
        <div className="mx-auto grid max-w-[1240px] gap-10 lg:grid-cols-[.7fr_1.3fr] lg:px-2"><div><p className="text-[10px] font-extrabold uppercase tracking-[.2em] text-[#4f8d24]">Pusat bantuan</p><h2 className="mt-4 text-4xl font-extrabold tracking-[-.065em] text-[#183b30]">Masih ada yang ingin ditanyakan?</h2></div><div className="divide-y divide-[#d8ddd3] border-y border-[#d8ddd3]">{faqs.map(f=><details key={f.q} className="group py-5"><summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-[13px] font-bold text-[#33483a]">{f.q}<span className="text-xl font-normal text-[#4f8d24] transition group-open:rotate-45">+</span></summary><p className="max-w-2xl pt-3 text-[12px] leading-6 text-[#758077]">{f.a}</p></details>)}</div></div>
      </section>

      <footer className="bg-[#142d23] px-5 py-10 text-white sm:px-8">
        <div className="mx-auto flex max-w-[1240px] flex-col gap-7 sm:flex-row sm:items-center sm:justify-between"><Link href="/" className="text-xl font-extrabold tracking-[-.06em]">kasira<span className="text-[#b7f000]">.</span></Link><nav aria-label="Navigasi footer" className="flex flex-wrap gap-x-6 gap-y-3 text-[11px] font-semibold text-[#48602f]"><Link href="/fitur" className="hover:text-white">Fitur</Link><Link href="/harga" className="hover:text-white">Harga</Link><Link href="/kontak" className="hover:text-white">Kontak</Link><Link href="/demo" className="hover:text-white">Demo</Link><Link href="/login" className="hover:text-white">Masuk</Link></nav></div>
        <div className="mx-auto mt-8 max-w-[1240px] border-t border-white/10 pt-6 text-[10px] text-white/40">© {new Date().getFullYear()} Kasira. Sistem operasional usaha.</div>
      </footer>
    </main>
  );
}
