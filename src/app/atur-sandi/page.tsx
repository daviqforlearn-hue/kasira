"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

// Halaman tujuan dari undangan email: staf membuat kata sandinya sendiri
export default function AturSandiPage() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function submit(formData: FormData) {
    setError(null);
    start(async () => {
      const password = String(formData.get("password") ?? "");
      if (password.length < 6) {
        setError("Kata sandi minimal 6 karakter");
        return;
      }
      const { error } = await createClient().auth.updateUser({ password });
      if (error) {
        setError(error.message);
        return;
      }
      router.push("/kasir");
      router.refresh();
    });
  }

  return (
    <div className="flex min-h-screen items-center justify-center px-5">
      <form action={submit} className="w-full max-w-sm space-y-4 rounded-2xl border border-forest/10 bg-white p-7">
        <h1 className="text-xl font-semibold">Buat kata sandi</h1>
        <p className="text-sm text-ink/70">Buat kata sandi untuk akun Kasira Anda.</p>
        <label className="block text-sm">
          <span className="mb-1 block text-ink/70">Kata sandi baru</span>
          <input name="password" type="password" minLength={6} required className="w-full rounded-lg border border-forest/15 px-3 py-2.5 outline-none focus:border-forest" />
        </label>
        {error && <p className="text-sm text-red-700">{error}</p>}
        <button disabled={pending} className="w-full rounded-full bg-forest py-3 font-medium text-white disabled:opacity-60">
          {pending ? "Menyimpan..." : "Simpan dan masuk"}
        </button>
      </form>
    </div>
  );
}
