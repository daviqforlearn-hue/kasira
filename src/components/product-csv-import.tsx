"use client";

import { useRef, useState, useTransition, type FormEvent } from "react";
import { importProductsFromCsv } from "@/app/actions";

type Result = {
  error?: string;
  inserted?: number;
  rejected?: number;
  rows?: Array<{ row: number; message: string }>;
};

export default function ProductCsvImport() {
  const formRef = useRef<HTMLFormElement>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [pending, startTransition] = useTransition();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setResult(null);
    startTransition(async () => {
      const response = await importProductsFromCsv(data);
      setResult(response);
      if (!response.error) formRef.current?.reset();
    });
  }

  return (
    <section className="space-y-4 rounded-2xl border border-forest/10 bg-white p-5">
      <div>
        <h2 className="font-semibold">Import produk CSV / Excel</h2>
        <p className="mt-1 text-sm text-ink/60">
          Impor hingga 1.000 produk sekaligus dari CSV atau Excel. Produk yang valid disimpan, sedangkan baris bermasalah ditampilkan beserta nomor barisnya.
        </p>
      </div>
      <div className="rounded-xl bg-forest/5 p-4 text-sm">
        <p className="font-medium">Format kolom</p>
        <p className="mt-1 text-ink/70">Wajib: <code>name, price</code>. Opsional: <code>sku, cost, stock, min_stock, category</code>.</p>
        <p className="mt-1 text-xs text-ink/60">Harga menggunakan angka tanpa simbol Rp atau pemisah ribuan. Kategori harus sudah dibuat pada toko ini. SKU kosong dibuat otomatis.</p>
        <a href="/template-produk.csv" download className="mt-3 inline-flex rounded-full border border-forest/20 px-3 py-2 text-xs font-medium text-forest hover:bg-white">
          Unduh template CSV
        </a>
      </div>
      <form ref={formRef} onSubmit={submit} className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <label className="grid flex-1 gap-1 text-sm">
          File CSV atau Excel (.csv / .xlsx, maksimal 2 MB)
          <input name="file" type="file" accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" required className="w-full rounded-lg border border-forest/15 px-3 py-2 text-sm file:mr-3 file:rounded-md file:border-0 file:bg-forest/10 file:px-3 file:py-1.5 file:text-forest" />
        </label>
        <button type="submit" disabled={pending} className="rounded-full bg-forest px-5 py-2.5 text-sm font-medium text-white disabled:cursor-not-allowed disabled:opacity-50">
          {pending ? "Mengimpor..." : "Impor produk"}
        </button>
      </form>
      {result?.error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{result.error}</p>}
      {result && !result.error && (
        <div aria-live="polite" className="space-y-3 rounded-xl border border-forest/10 p-4">
          <p className="text-sm font-medium">Impor selesai: {result.inserted ?? 0} produk ditambahkan, {result.rejected ?? 0} baris ditolak.</p>
          {(result.rows ?? []).length > 0 && (
            <div className="max-h-64 overflow-auto">
              <table className="w-full text-left text-xs">
                <thead><tr className="border-b border-forest/10 text-ink/60"><th className="py-2 pr-3">Baris</th><th className="py-2">Keterangan</th></tr></thead>
                <tbody>{result.rows?.map((item, index) => (
                  <tr key={index} className="border-b border-forest/5 last:border-0">
                    <td className="py-2 pr-3 tabular-nums">{item.row}</td>
                    <td className="py-2 text-red-700">{item.message}</td>
                  </tr>
                ))}</tbody>
              </table>
              {(result.rejected ?? 0) > (result.rows?.length ?? 0) && <p className="pt-2 text-xs text-ink/60">Hanya 100 kesalahan pertama yang ditampilkan.</p>}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
