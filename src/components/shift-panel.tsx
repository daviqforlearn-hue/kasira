"use client";

import { useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { closeShift, openShift, type ShiftActionResult } from "@/app/actions";
import { rupiah } from "@/lib/format";

type Shift = {
  id: string;
  opened_at: string;
  opening_cash: number;
};

export default function ShiftPanel({ shift }: { shift: Shift | null }) {
  const router = useRouter();
  const [openingCash, setOpeningCash] = useState("0");
  const [closingCash, setClosingCash] = useState("");
  const [note, setNote] = useState("");
  const [message, setMessage] = useState<ShiftActionResult | null>(null);
  const [pending, start] = useTransition();

  function handleOpen(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    submitOpen(new FormData(event.currentTarget));
  }

  function handleClose(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    submitClose(new FormData(event.currentTarget));
  }

  function submitOpen(formData: FormData) {
    setMessage(null);
    start(async () => {
      const result = await openShift(formData);
      setMessage(result);
      if (result.info) { setClosingCash(""); setNote(""); router.refresh(); }
    });
  }

  function submitClose(formData: FormData) {
    setMessage(null);
    start(async () => {
      const result = await closeShift(formData);
      setMessage(result);
      if (result.info) { setClosingCash(""); setNote(""); router.refresh(); }
    });
  }

  return (
    <section className="mb-6 rounded-2xl border border-forest/10 bg-white p-5">
      {shift ? (
        <>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-forest">Shift sedang berjalan</p>
              <h2 className="mt-1 text-lg font-semibold">Kasir aktif</h2>
              <p className="mt-1 text-sm text-ink/60">
                Dibuka {new Date(shift.opened_at).toLocaleString("id-ID")}
              </p>
              <p className="mt-1 text-sm text-ink/70">Modal awal: {rupiah(Number(shift.opening_cash))}</p>
            </div>
            <span className="rounded-full bg-sage px-3 py-1 text-xs font-medium text-forest">Terbuka</span>
          </div>

          <form onSubmit={handleClose} className="mt-5 grid gap-3 md:grid-cols-[1fr_1fr_auto] md:items-end">
            <input type="hidden" name="shift_id" value={shift.id} />
            <label className="block text-sm">
              <span className="mb-1 block text-ink/70">Kas fisik saat tutup</span>
              <input
                name="closing_cash"
                type="number"
                min="0"
                step="0.01"
                inputMode="decimal"
                value={closingCash}
                onChange={(e) => setClosingCash(e.target.value)}
                required
                className="w-full rounded-lg border border-forest/15 px-3 py-2.5 outline-none focus:border-forest"
                placeholder="Masukkan jumlah uang di laci"
              />
            </label>
            <label className="block text-sm">
              <span className="mb-1 block text-ink/70">Keterangan selisih (jika ada)</span>
              <input
                name="note"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                maxLength={250}
                className="w-full rounded-lg border border-forest/15 px-3 py-2.5 outline-none focus:border-forest"
                placeholder="Contoh: uang kembalian kurang"
              />
            </label>
            <button disabled={pending} className="rounded-full border border-forest px-5 py-2.5 text-sm font-medium text-forest disabled:opacity-50">
              {pending ? "Memproses..." : "Tutup shift"}
            </button>
          </form>
        </>
      ) : (
        <>
          <p className="text-xs font-semibold uppercase tracking-wide text-forest">Sebelum mulai transaksi</p>
          <h2 className="mt-1 text-lg font-semibold">Buka shift kasir</h2>
          <p className="mt-1 text-sm text-ink/60">
            Catat modal awal di laci kas. Transaksi tidak dapat dilakukan sebelum shift dibuka.
          </p>
          <form onSubmit={handleOpen} className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-end">
            <label className="block flex-1 text-sm">
              <span className="mb-1 block text-ink/70">Modal awal</span>
              <input
                name="opening_cash"
                type="number"
                min="0"
                step="0.01"
                inputMode="decimal"
                value={openingCash}
                onChange={(e) => setOpeningCash(e.target.value)}
                required
                className="w-full rounded-lg border border-forest/15 px-3 py-2.5 outline-none focus:border-forest"
              />
            </label>
            <button disabled={pending} className="rounded-full bg-forest px-6 py-2.5 text-sm font-medium text-white disabled:opacity-50">
              {pending ? "Membuka..." : "Buka shift"}
            </button>
          </form>
        </>
      )}

      {message?.error && (
        <p role="alert" className="mt-3 text-sm text-red-700">
          {message.error}
          {message.needsNote && message.expectedCash !== undefined && message.difference !== undefined && (
            <span className="mt-1 block">
              Kas seharusnya {rupiah(message.expectedCash)}. Selisih {rupiah(message.difference)}.
            </span>
          )}
        </p>
      )}
      {message?.info && (
        <p role="status" className="mt-3 text-sm text-forest">
          {message.info}
          {message.expectedCash !== undefined && message.difference !== undefined && (
            <span className="mt-1 block">
              Kas seharusnya {rupiah(message.expectedCash)}. Selisih {rupiah(message.difference)}.
            </span>
          )}
        </p>
      )}
    </section>
  );
}
