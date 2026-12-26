"use client";

import Link from "next/link";
import { useState } from "react";
import type { FormEvent } from "react";

const supportEmail = "daviq9229@gmail.com";
const supportPhone = "081533465250";
const whatsappLink = "https://wa.me/6281533465250";

export default function ContactPage() {
  const [status, setStatus] = useState<{ kind: "success" | "error"; message: string } | null>(null);
  const [sending, setSending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending) return;
    setSending(true);
    setStatus(null);
    const form = event.currentTarget;
    const data = new FormData(form);
    try {
      const response = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: data.get("name"),
          email: data.get("email"),
          store_type: data.get("store_type"),
          message: data.get("message"),
          website: data.get("website"),
        }),
      });
      const result = await response.json() as { ok?: boolean; message?: string };
      if (!response.ok || !result.ok) throw new Error(result.message || "Pesan gagal dikirim. Coba lagi.");
      form.reset();
      setStatus({ kind: "success", message: result.message || "Pesan berhasil dikirim." });
    } catch (error) {
      setStatus({
        kind: "error",
        message: error instanceof Error ? error.message : "Koneksi bermasalah. Silakan coba lagi.",
      });
    } finally {
      setSending(false);
    }
  }

  return <main className="min-h-screen bg-[#f8f1e5] text-[#202b25]">
    <header className="mx-auto flex max-w-6xl items-center justify-between px-5 py-6 sm:px-8">
      <Link href="/" className="text-2xl font-extrabold tracking-[-.07em] text-[#123d2e]">kasira<span className="text-[#4f8d24]">.</span></Link>
      <nav className="flex items-center gap-4 text-xs font-bold sm:gap-7 sm:text-sm"><Link href="/fitur" className="hover:text-[#4f8d24]">Fitur</Link><Link href="/harga" className="hover:text-[#4f8d24]">Harga</Link><Link href="/kontak" aria-current="page" className="text-[#4f8d24]">Kontak</Link><Link href="/login" className="hidden sm:inline">Masuk</Link><Link href="/daftar" className="rounded-full bg-[#b7f000] px-4 py-2.5 text-[#172b0d]">Mulai gratis</Link></nav>
    </header>
    <section className="bg-[#102608] px-5 py-16 text-[#f6f7e9] sm:px-8 sm:py-24"><div className="mx-auto max-w-6xl"><p className="text-[10px] font-extrabold uppercase tracking-[.22em] text-[#b7f000]">Kontak Kasira</p><h1 className="mt-5 max-w-3xl text-5xl font-extrabold leading-[1.02] tracking-[-.07em] sm:text-7xl">Ada yang ingin ditanyakan?</h1><p className="mt-6 max-w-xl text-sm leading-7 text-[#c1cbb7]">Ceritakan kebutuhan toko atau pertanyaan tentang penggunaan Kasira. Tim kami akan membantu melalui kanal kontak resmi.</p></div></section>
    <section className="mx-auto grid max-w-6xl gap-12 px-5 py-14 sm:px-8 sm:py-20 md:grid-cols-[.8fr_1.2fr]">
      <div><p className="text-[10px] font-extrabold uppercase tracking-[.2em] text-[#4f8d24]">Sampaikan kebutuhan</p><h2 className="mt-4 text-3xl font-extrabold tracking-[-.055em] text-[#183b30]">Biar kami memahami konteks toko Anda.</h2><p className="mt-5 text-sm leading-7 text-[#6d796f]">Pilih jenis usaha dan jelaskan pertanyaan secara singkat. Jangan kirim kata sandi atau informasi pembayaran sensitif melalui formulir ini.</p><div className="mt-8 border-t border-[#ded5c7] pt-5"><p className="text-xs font-bold uppercase tracking-wider text-[#4f8d24]">Butuh melihat produk?</p><Link href="/demo" className="mt-3 inline-flex text-sm font-bold text-[#183b30] underline decoration-[#b7f000] decoration-2 underline-offset-4">Jelajahi demo Kasira ↗</Link></div></div>
      <div className="rounded-[26px] border border-[#e0d6c6] bg-[#fffaf1] p-6 shadow-[0_18px_50px_rgba(20,45,35,.06)] sm:p-8">
        <div className="mb-6 grid gap-3 sm:grid-cols-2"><a href={"mailto:" + supportEmail} className="rounded-xl border border-[#ded5c7] bg-white p-4 text-sm font-semibold text-[#183b30] hover:border-[#4f8d24]"><span className="block text-[10px] uppercase tracking-wider text-[#7b877b]">Email</span>{supportEmail}</a><a href={whatsappLink} target="_blank" rel="noreferrer" className="rounded-xl border border-[#ded5c7] bg-white p-4 text-sm font-semibold text-[#183b30] hover:border-[#4f8d24]"><span className="block text-[10px] uppercase tracking-wider text-[#7b877b]">WhatsApp</span>{supportPhone}</a></div>
        <form onSubmit={submit} className="space-y-5">
          <label className="block text-sm font-semibold text-[#33483a]">Nama<input name="name" required minLength={2} maxLength={100} autoComplete="name" className="mt-2 w-full rounded-xl border border-[#ded5c7] bg-white px-4 py-3 font-normal outline-none focus:border-[#4f8d24]" /></label>
          <label className="block text-sm font-semibold text-[#33483a]">Email<input name="email" type="email" required maxLength={160} autoComplete="email" className="mt-2 w-full rounded-xl border border-[#ded5c7] bg-white px-4 py-3 font-normal outline-none focus:border-[#4f8d24]" /></label>
          <label className="block text-sm font-semibold text-[#33483a]">Jenis toko<select name="store_type" required defaultValue="" className="mt-2 w-full rounded-xl border border-[#ded5c7] bg-white px-4 py-3 font-normal outline-none focus:border-[#4f8d24]"><option value="" disabled>Pilih jenis toko</option><option>Warung / kelontong</option><option>Fashion / aksesori</option><option>Elektronik</option><option>Apotek / toko obat</option><option>Lainnya</option></select></label>
          <label className="block text-sm font-semibold text-[#33483a]">Pertanyaan atau kebutuhan<textarea name="message" required minLength={10} maxLength={2000} rows={5} className="mt-2 w-full resize-y rounded-xl border border-[#ded5c7] bg-white px-4 py-3 font-normal outline-none focus:border-[#4f8d24]" /></label>
          <div aria-hidden="true" className="absolute -left-[10000px] h-px w-px overflow-hidden"><label>Website<input name="website" tabIndex={-1} autoComplete="off" /></label></div>
          <button type="submit" disabled={sending} className="w-full rounded-full bg-[#0b4f3f] px-6 py-3.5 text-sm font-extrabold text-white transition hover:bg-[#073e32] disabled:cursor-wait disabled:opacity-60">{sending ? "Mengirim..." : "Kirim pesan"}</button>
          {status && <p role="status" aria-live="polite" className={`rounded-xl px-4 py-3 text-sm leading-6 ${status.kind === "success" ? "bg-[#edf5e6] text-[#315c2d]" : "bg-[#fff0ec] text-[#9b3f2c]"}`}>{status.message}</p>}
        </form>
      </div>
    </section>
    <footer className="bg-[#142d23] px-5 py-8 text-xs text-white/60 sm:px-8"><div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4"><Link href="/" className="text-lg font-extrabold text-white">kasira<span className="text-[#b7f000]">.</span></Link><div className="flex gap-5"><Link href="/fitur">Fitur</Link><Link href="/harga">Harga</Link><Link href="/kontak">Kontak</Link></div><span>© {new Date().getFullYear()} Kasira</span></div></footer>
  </main>;
}
