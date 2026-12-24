"use client";

import { useRef, useState, useTransition } from "react";
import { addStaff, type AuthResult } from "@/app/actions";

const input = "w-full rounded-lg border border-forest/15 bg-white px-3 py-2.5 text-sm outline-none focus:border-forest";

export default function StaffAddForm({ canAddAdmin }: { canAddAdmin: boolean }) {
  const formRef = useRef<HTMLFormElement>(null);
  const [result, setResult] = useState<AuthResult | null>(null);
  const [undang, setUndang] = useState(true);
  const [pending, start] = useTransition();

  function submit(formData: FormData) {
    setResult(null);
    start(async () => {
      const res = await addStaff(formData);
      setResult(res);
      if (res.info) formRef.current?.reset();
    });
  }

  return (
    <form ref={formRef} action={submit} className="grid gap-3 sm:grid-cols-2">
      <input name="email" type="email" required placeholder="Email staf" className={input} />
      <select name="role" className={input} defaultValue="kasir">
        <option value="kasir">Kasir</option>
        {canAddAdmin && <option value="admin">Admin</option>}
      </select>
      <label className="flex items-center gap-2 text-sm text-ink/70 sm:col-span-2">
        <input type="checkbox" name="undang" value="1" checked={undang} onChange={(e) => setUndang(e.target.checked)} />
        Kirim undangan email (staf membuat kata sandinya sendiri)
      </label>
      {!undang && (
        <input name="password" type="password" minLength={6} placeholder="Kata sandi sementara (min. 6 karakter)" className={`${input} sm:col-span-2`} />
      )}
      <button disabled={pending} className="rounded-full bg-forest py-2.5 text-sm font-medium text-white disabled:opacity-60 sm:col-span-2">
        {pending ? "Menyimpan..." : "Tambah pengguna"}
      </button>
      {result?.error && <p className="text-sm text-red-700 sm:col-span-2">{result.error}</p>}
      {result?.info && <p className="text-sm text-forest sm:col-span-2">{result.info}</p>}
    </form>
  );
}
