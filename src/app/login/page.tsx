"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState, useTransition } from "react";
import { login, signup, type AuthResult } from "@/app/actions";

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [mode, setMode] = useState<"masuk" | "daftar">(
    params.get("mode") === "daftar" ? "daftar" : "masuk"
  );
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function submit(formData: FormData) {
    setError(null);
    setInfo(null);
    start(async () => {
      const res: AuthResult = mode === "masuk" ? await login(formData) : await signup(formData);
      if (res.error) setError(res.error);
      if (res.info) setInfo(res.info);
    });
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center px-5">
      <Link href="/" className="mb-8 text-xl font-semibold text-forest">Kasira</Link>

      <div className="w-full max-w-sm rounded-2xl border border-forest/10 bg-white p-7">
        <div className="mb-6 grid grid-cols-2 rounded-full bg-sage p-1 text-sm">
          {(["masuk", "daftar"] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMode(m)}
              className={`rounded-full py-2 capitalize ${
                mode === m ? "bg-white font-medium text-forest shadow-sm" : "text-ink/60"
              }`}
            >
              {m === "masuk" ? "Masuk" : "Daftar"}
            </button>
          ))}
        </div>

        <form action={submit} className="space-y-4">
          {mode === "daftar" && (
            <label className="block text-sm">
              <span className="mb-1 block text-ink/70">Nama toko</span>
              <input name="nama_toko" required className="w-full rounded-lg border border-forest/15 px-3 py-2.5 outline-none focus:border-forest" />
            </label>
          )}
          <label className="block text-sm">
            <span className="mb-1 block text-ink/70">Email</span>
            <input name="email" type="email" required className="w-full rounded-lg border border-forest/15 px-3 py-2.5 outline-none focus:border-forest" />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block text-ink/70">Kata sandi</span>
            <input name="password" type="password" minLength={6} required className="w-full rounded-lg border border-forest/15 px-3 py-2.5 outline-none focus:border-forest" />
          </label>

          {error && <p className="text-sm text-red-700">{error}</p>}
          {info && <p className="text-sm text-forest">{info}</p>}

          <button
            disabled={pending}
            className="w-full rounded-full bg-forest py-3 font-medium text-white disabled:opacity-60"
          >
            {pending ? "Memproses..." : mode === "masuk" ? "Masuk" : "Buat akun"}
          </button>
        </form>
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
