"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export default function SetPasswordForm() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function submit(formData: FormData) {
    setError(null);
    start(async () => {
      const password = String(formData.get("password") ?? "");
      const confirmation = String(formData.get("confirmation") ?? "");
      if (password.length < 8) {
        setError("Kata sandi minimal 8 karakter.");
        return;
      }
      if (password !== confirmation) {
        setError("Konfirmasi kata sandi tidak sama.");
        return;
      }

      const supabase = createClient();
      const { error: updateError } = await supabase.auth.updateUser({ password });
      if (updateError) {
        setError("Kata sandi gagal diperbarui. Buka kembali tautan pemulihan terbaru.");
        return;
      }

      const { data: { user } } = await supabase.auth.getUser();
      router.replace(user?.app_metadata?.account_type === "pelanggan" ? "/pelanggan" : "/kasir");
      router.refresh();
    });
  }

  return (
    <main className="flex min-h-screen items-center justify-center px-5 py-10">
      <form action={submit} className="w-full max-w-sm space-y-4 rounded-2xl border border-forest/10 bg-white p-7">
        <p className="text-sm font-semibold text-forest">Kasira</p>
        <h1 className="text-2xl font-semibold">Buat kata sandi baru</h1>
        <p className="text-sm leading-6 text-ink/60">Gunakan minimal 8 karakter dan konfirmasi kata sandi yang sama.</p>
        <label className="block text-sm">
          <span className="mb-1 block text-ink/70">Kata sandi baru</span>
          <input name="password" type="password" autoComplete="new-password" minLength={8} required className="w-full rounded-lg border border-forest/15 px-3 py-2.5 outline-none focus:border-forest" />
        </label>
        <label className="block text-sm">
          <span className="mb-1 block text-ink/70">Ulangi kata sandi</span>
          <input name="confirmation" type="password" autoComplete="new-password" minLength={8} required className="w-full rounded-lg border border-forest/15 px-3 py-2.5 outline-none focus:border-forest" />
        </label>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <button disabled={pending} className="w-full rounded-full bg-forest py-3 font-medium text-white disabled:opacity-60">
          {pending ? "Menyimpan..." : "Simpan kata sandi"}
        </button>
      </form>
    </main>
  );
}
