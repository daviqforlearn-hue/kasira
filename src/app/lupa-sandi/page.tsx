"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { forgotPassword, type AuthResult } from "@/app/auth-actions";

export default function ForgotPasswordPage() {
  const [result, setResult] = useState<AuthResult | null>(null);
  const [pending, start] = useTransition();

  function submit(formData: FormData) {
    setResult(null);
    start(async () => setResult(await forgotPassword(formData)));
  }

  return (
    <main className="flex min-h-screen items-center justify-center px-5 py-10">
      <section className="w-full max-w-sm rounded-2xl border border-forest/10 bg-white p-7">
        <Link href="/" className="text-xl font-semibold text-forest">Kasira</Link>
        <h1 className="mt-6 text-2xl font-semibold">Lupa kata sandi?</h1>
        <p className="mt-2 text-sm leading-6 text-ink/60">
          Masukkan email akun. Jika terdaftar, kami akan mengirim tautan untuk membuat kata sandi baru.
        </p>
        <form action={submit} className="mt-6 space-y-4">
          <label className="block text-sm">
            <span className="mb-1 block text-ink/70">Email</span>
            <input name="email" type="email" autoComplete="email" required className="w-full rounded-lg border border-forest/15 px-3 py-2.5 outline-none focus:border-forest" />
          </label>
          {result?.error && <p role="alert" className="text-sm text-red-700">{result.error}</p>}
          {result?.info && <p role="status" className="text-sm text-forest">{result.info}</p>}
          <button disabled={pending} className="w-full rounded-full bg-forest py-3 font-medium text-white disabled:opacity-60">
            {pending ? "Mengirim..." : "Kirim tautan pemulihan"}
          </button>
        </form>
        <Link href="/login" className="mt-5 block text-center text-sm text-forest underline underline-offset-4">
          Kembali ke masuk
        </Link>
      </section>
    </main>
  );
}
