"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState, useTransition } from "react";
import { loginAccount, signupAccount, type AuthResult } from "@/app/auth-actions";

function LoginForm() {
  const params = useSearchParams();
  const callbackError = params.get("auth") === "callback_error";
  const idleExpired = params.get("reason") === "idle";
  const signupEnabled = process.env.NEXT_PUBLIC_SIGNUP_ENABLED === "true";
  const [mode, setMode] = useState<"masuk" | "daftar">(
    params.get("mode") === "daftar" ? "daftar" : "masuk"
  );
  const [accountType, setAccountType] = useState<"pemilik" | "pelanggan">("pemilik");
  const [businessType, setBusinessType] = useState("Toko / Retail");
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function submit(formData: FormData) {
    setError(null);
    setInfo(null);
    if (mode === "daftar" && !signupEnabled) {
      setInfo("Pendaftaran akun sementara ditutup sampai peluncuran Kasira. Kamu tetap bisa mencoba demo.");
      return;
    }
    formData.set("account_type", accountType);
    start(async () => {
      const res: AuthResult = mode === "masuk"
        ? await loginAccount(formData)
        : await signupAccount(formData);
      if (res.error) setError(res.error);
      if (res.info) setInfo(res.info);
    });
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center px-5 py-10">
      <Link href="/" className="mb-8 text-xl font-semibold text-forest">Kasira</Link>

      <div className="w-full max-w-sm rounded-2xl border border-forest/10 bg-white p-7">
        <div className="mb-6 grid grid-cols-2 rounded-full bg-sage p-1 text-sm">
          {(["masuk", "daftar"] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => { setMode(m); setError(null); setInfo(null); }}
              className={`rounded-full py-2 capitalize ${
                mode === m ? "bg-white font-medium text-forest shadow-sm" : "text-ink/60"
              }`}
            >
              {m === "masuk" ? "Masuk" : "Daftar"}
            </button>
          ))}
        </div>

        {callbackError && (
          <p role="alert" className="mb-4 text-sm text-red-700">Tautan verifikasi atau pemulihan tidak valid atau sudah kedaluwarsa. Minta tautan baru.</p>
        )}
        {idleExpired && (
          <p role="status" className="mb-4 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">Sesi berakhir setelah 30 menit tanpa aktivitas. Silakan masuk kembali.</p>
        )}
        {mode === "daftar" && !signupEnabled ? <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950"><p className="font-semibold">Pendaftaran belum dibuka</p><p className="mt-1 leading-6">Pembuatan akun baru akan dibuka setelah seluruh persiapan Kasira selesai. Untuk sekarang, kamu tetap bisa menjelajahi demo tanpa membuat akun.</p><Link href="/demo" className="mt-3 inline-flex rounded-full bg-emerald-900 px-4 py-2 text-xs font-semibold text-white">Jelajahi demo</Link></div> : <form action={submit} className="space-y-4">
          {mode === "daftar" && (
            <>
              <fieldset className="space-y-2">
                <legend className="mb-2 text-sm font-medium text-ink">Daftar sebagai</legend>
                <label className={`flex cursor-pointer gap-3 rounded-xl border p-3 ${
                  accountType === "pemilik" ? "border-forest bg-sage/60" : "border-forest/15"
                }`}>
                  <input
                    type="radio"
                    name="account_type_choice"
                    value="pemilik"
                    checked={accountType === "pemilik"}
                    onChange={() => setAccountType("pemilik")}
                    className="mt-1 accent-forest"
                  />
                  <span>
                    <span className="block text-sm font-semibold text-ink">Pemilik usaha</span>
                    <span className="mt-1 block text-xs leading-5 text-ink/60">
                      Membuat toko dan mengelola produk, stok, transaksi, serta staf.
                    </span>
                  </span>
                </label>
                <label className={`flex cursor-pointer gap-3 rounded-xl border p-3 ${
                  accountType === "pelanggan" ? "border-forest bg-sage/60" : "border-forest/15"
                }`}>
                  <input
                    type="radio"
                    name="account_type_choice"
                    value="pelanggan"
                    checked={accountType === "pelanggan"}
                    onChange={() => setAccountType("pelanggan")}
                    className="mt-1 accent-forest"
                  />
                  <span>
                    <span className="block text-sm font-semibold text-ink">Pelanggan</span>
                    <span className="mt-1 block text-xs leading-5 text-ink/60">
                      Akun untuk pelanggan, tanpa akses pengelolaan toko.
                    </span>
                  </span>
                </label>
              </fieldset>

              {accountType === "pemilik" && (
                <>
                  <label className="block text-sm">
                    <span className="mb-1 block text-ink/70">Jenis usaha</span>
                    <select name="business_type" value={businessType} onChange={(event) => setBusinessType(event.target.value)} required className="w-full rounded-lg border border-forest/15 bg-white px-3 py-2.5 outline-none focus:border-forest">
                      {[
                        "Toko / Retail", "Coffee Shop / Kafe", "Restoran / Rumah Makan",
                        "Rental Mobil / Motor", "Rental Barang / Peralatan", "Grosir / Distributor",
                        "Apotek / Toko Kesehatan", "Laundry", "Salon / Barbershop",
                        "Bengkel", "Jasa / Profesional", "Minimarket", "Lainnya",
                      ].map((type) => <option key={type} value={type}>{type}</option>)}
                    </select>
                  </label>
                  {businessType === "Lainnya" && (
                    <label className="block text-sm">
                      <span className="mb-1 block text-ink/70">Tulis jenis usaha</span>
                      <input name="business_type_custom" required minLength={2} maxLength={80} placeholder="Contoh: studio foto, pet shop, atau usaha lainnya" className="w-full rounded-lg border border-forest/15 px-3 py-2.5 outline-none focus:border-forest" />
                    </label>
                  )}
                  <label className="block text-sm">
                    <span className="mb-1 block text-ink/70">Nama toko / usaha</span>
                    <input name="nama_toko" required maxLength={100} autoComplete="organization" className="w-full rounded-lg border border-forest/15 px-3 py-2.5 outline-none focus:border-forest" />
                  </label>
                  <label className="block text-sm">
                    <span className="mb-1 block text-ink/70">Alamat usaha</span>
                    <textarea name="alamat_toko" required maxLength={250} rows={2} autoComplete="street-address" className="w-full rounded-lg border border-forest/15 px-3 py-2.5 outline-none focus:border-forest" />
                  </label>
                  <fieldset className="space-y-2">
                    <legend className="text-sm font-medium text-ink">Metode pembayaran yang diterima</legend>
                    {[
                      ["tunai", "Tunai"],
                      ["kartu", "Kartu debit/kredit"],
                      ["transfer", "Transfer bank"],
                      ["qris", "QRIS"],
                    ].map(([value, label]) => (
                      <label key={value} className="flex min-h-11 items-center gap-3 rounded-lg border border-forest/15 px-3 py-2 text-sm">
                        <input type="checkbox" name="payment_methods" value={value} defaultChecked={value === "tunai"} className="h-4 w-4 accent-forest" />
                        {label}
                      </label>
                    ))}
                  </fieldset>
                </>
              )}
            </>
          )}
          <label className="block text-sm">
            <span className="mb-1 block text-ink/70">Email</span>
            <input name="email" type="email" autoComplete="email" required className="w-full rounded-lg border border-forest/15 px-3 py-2.5 outline-none focus:border-forest" />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block text-ink/70">Kata sandi</span>
            <input name="password" type="password" minLength={mode === "daftar" ? 8 : 1} autoComplete={mode === "daftar" ? "new-password" : "current-password"} required className="w-full rounded-lg border border-forest/15 px-3 py-2.5 outline-none focus:border-forest" />
            {mode === "daftar" && <span className="mt-1 block text-xs text-ink/50">Minimal 8 karakter.</span>}
          </label>
          {mode === "masuk" && (
            <div className="text-right text-xs">
              <Link href="/lupa-sandi" className="text-forest underline underline-offset-4">Lupa kata sandi?</Link>
            </div>
          )}

          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
          {info && <p role="status" className="text-sm text-forest">{info}</p>}

          <button
            disabled={pending}
            className="w-full rounded-full bg-forest py-3 font-medium text-white disabled:opacity-60"
          >
            {pending ? "Memproses..." : mode === "masuk" ? "Masuk" : "Buat akun"}
          </button>
        </form>}
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}
