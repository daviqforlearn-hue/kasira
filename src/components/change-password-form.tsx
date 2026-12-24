"use client";

import { useRef, useState, useTransition } from "react";
import { changePassword, type AuthResult } from "@/app/actions";

const input = "w-full rounded-lg border border-forest/15 bg-white px-3 py-2.5 outline-none focus:border-forest";

export default function ChangePasswordForm() {
  const formRef = useRef<HTMLFormElement>(null);
  const [result, setResult] = useState<AuthResult | null>(null);
  const [pending, start] = useTransition();

  function submit(formData: FormData) {
    setResult(null);
    start(async () => {
      const res = await changePassword(formData);
      setResult(res);
      if (res.info) formRef.current?.reset();
    });
  }

  return (
    <form ref={formRef} action={submit} className="space-y-4">
      <label className="block text-sm">
        <span className="mb-1 block text-ink/70">Kata sandi baru</span>
        <input name="password" type="password" minLength={6} required className={input} />
      </label>
      {result?.error && <p className="text-sm text-red-700">{result.error}</p>}
      {result?.info && <p className="text-sm text-forest">{result.info}</p>}
      <button
        disabled={pending}
        className="rounded-full bg-forest px-6 py-2.5 text-sm font-medium text-white disabled:opacity-60"
      >
        {pending ? "Menyimpan..." : "Ubah kata sandi"}
      </button>
    </form>
  );
}
