"use client";

import { useState, useTransition } from "react";
import { deleteAccount } from "@/app/actions";

const input = "w-full rounded-lg border border-red-300 bg-white px-3 py-2.5 outline-none focus:border-red-700";

export default function DeleteAccountForm() {
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function submit(formData: FormData) {
    setError(null);
    start(async () => {
      const res = await deleteAccount(formData);
      if (res?.error) setError(res.error);
    });
  }

  return (
    <form action={submit} className="space-y-3">
      <label className="block text-sm">
        <span className="mb-1 block text-ink/70">Ketik HAPUS untuk konfirmasi</span>
        <input name="confirm" required autoComplete="off" className={input} />
      </label>
      {error && <p className="text-sm text-red-700">{error}</p>}
      <button
        disabled={pending}
        className="rounded-full bg-red-700 px-6 py-2.5 text-sm font-medium text-white disabled:opacity-60"
      >
        {pending ? "Menghapus..." : "Hapus akun dan semua data toko"}
      </button>
    </form>
  );
}
