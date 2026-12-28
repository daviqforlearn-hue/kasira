"use client";

import { useRef, useState, useTransition, type ChangeEvent, type FormEvent } from "react";
import { importProductsFromCsv, previewProductsImport } from "@/app/actions";

type Result = {
  error?: string;
  inserted?: number;
  rejected?: number;
  rows?: Array<{ row: number; message: string }>;
};

type Preview = {
  error?: string;
  headers?: string[];
  sampleRows?: string[][];
  totalRows?: number;
};

const fields = [
  { key: "name", label: "Nama produk", required: true },
  { key: "price", label: "Harga jual", required: true },
  { key: "sku", label: "SKU / barcode", required: false },
  { key: "cost", label: "Harga modal", required: false },
  { key: "stock", label: "Stok awal", required: false },
  { key: "min_stock", label: "Stok minimum", required: false },
  { key: "category", label: "Kategori", required: false },
] as const;

type FieldKey = (typeof fields)[number]["key"];

const aliases: Record<FieldKey, string[]> = {
  name: ["name", "nama", "nama_produk", "product_name", "produk"],
  price: ["price", "harga", "harga_jual", "selling_price"],
  sku: ["sku", "barcode", "kode_barang", "kode_produk"],
  cost: ["cost", "modal", "harga_modal", "purchase_price"],
  stock: ["stock", "stok", "stok_awal", "initial_stock"],
  min_stock: ["min_stock", "stok_minimum", "minimum_stock", "stok_min"],
  category: ["category", "kategori", "nama_kategori"],
};

function suggestMapping(headers: string[]): Partial<Record<FieldKey, string>> {
  const result: Partial<Record<FieldKey, string>> = {};
  const used = new Set<string>();
  for (const field of fields) {
    const match = aliases[field.key].find((alias) => headers.includes(alias) && !used.has(alias));
    if (match) {
      result[field.key] = match;
      used.add(match);
    }
  }
  return result;
}

export default function ProductCsvImport() {
  const formRef = useRef<HTMLFormElement>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [mapping, setMapping] = useState<Partial<Record<FieldKey, string>>>({});
  const [pending, startTransition] = useTransition();

  function selectFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    setResult(null);
    setPreview(null);
    setMapping({});
    if (!file) return;

    const data = new FormData();
    data.set("file", file);
    startTransition(async () => {
      const response = await previewProductsImport(data);
      setPreview(response);
      if (response.headers) setMapping(suggestMapping(response.headers));
    });
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!preview?.headers) {
      setResult({ error: "Pilih file dan tunggu pratinjau selesai sebelum mengimpor." });
      return;
    }
    if (!mapping.name || !mapping.price) {
      setResult({ error: "Petakan kolom Nama produk dan Harga jual terlebih dahulu." });
      return;
    }

    const data = new FormData(event.currentTarget);
    data.set("column_mapping", JSON.stringify(mapping));
    setResult(null);
    startTransition(async () => {
      const response = await importProductsFromCsv(data);
      setResult(response);
      if (!response.error) {
        formRef.current?.reset();
        setPreview(null);
        setMapping({});
      }
    });
  }

  return (
    <section className="space-y-4 rounded-2xl border border-forest/10 bg-white p-5">
      <div>
        <h2 className="font-semibold">Import produk CSV / Excel</h2>
        <p className="mt-1 text-sm text-ink/60">
          Impor hingga 1.000 produk sekaligus. Petakan nama kolom dari file Anda, periksa sampel data, lalu jalankan impor. Baris bermasalah dilaporkan dengan nomor baris.
        </p>
      </div>
      <div className="rounded-xl bg-forest/5 p-4 text-sm">
        <p className="font-medium">Kolom yang didukung</p>
        <p className="mt-1 text-ink/70">Wajib: nama produk dan harga jual. Opsional: SKU/barcode, harga modal, stok awal, stok minimum, dan kategori.</p>
        <p className="mt-1 text-xs text-ink/60">Harga menggunakan angka tanpa simbol Rp atau pemisah ribuan. Kategori harus sudah dibuat pada cabang aktif. SKU kosong dibuat otomatis.</p>
        <a href="/template-produk.csv" download className="mt-3 inline-flex rounded-full border border-forest/20 px-3 py-2 text-xs font-medium text-forest hover:bg-white">
          Unduh template CSV
        </a>
      </div>
      <form ref={formRef} onSubmit={submit} className="space-y-4">
        <label className="grid gap-1 text-sm">
          File CSV atau Excel (.csv / .xlsx, maksimal 2 MB)
          <input
            name="file"
            type="file"
            accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            required
            onChange={selectFile}
            className="w-full rounded-lg border border-forest/15 px-3 py-2 text-sm file:mr-3 file:rounded-md file:border-0 file:bg-forest/10 file:px-3 file:py-1.5 file:text-forest"
          />
        </label>

        {pending && <p role="status" className="text-sm text-ink/60">Membaca file dan menyiapkan pratinjau...</p>}
        {preview?.error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{preview.error}</p>}

        {preview?.headers && (
          <div className="space-y-4 rounded-xl border border-forest/10 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold">Pemetaan kolom</h3>
                <p className="text-xs text-ink/60">{preview.totalRows ?? 0} baris data ditemukan. Cocokkan setiap field dengan header file.</p>
              </div>
              <span className="rounded-full bg-forest/5 px-3 py-1 text-xs font-medium text-forest">{preview.headers.length} kolom</span>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {fields.map((field) => (
                <label key={field.key} className="grid gap-1 text-xs text-ink/65">
                  <span>{field.label}{field.required ? " *" : " (opsional)"}</span>
                  <select
                    value={mapping[field.key] ?? ""}
                    onChange={(event) => setMapping((current) => ({ ...current, [field.key]: event.target.value }))}
                    className="min-h-10 rounded-lg border border-forest/15 bg-white px-3 text-sm text-ink"
                  >
                    <option value="">— Tidak digunakan —</option>
                    {preview.headers?.map((header) => <option key={header} value={header}>{header}</option>)}
                  </select>
                </label>
              ))}
            </div>

            <div className="space-y-2">
              <h4 className="text-xs font-semibold text-ink/70">Pratinjau 4 baris pertama</h4>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[520px] text-left text-xs">
                  <thead><tr className="border-b border-forest/10">{preview.headers.map((header) => <th key={header} className="px-2 py-2 font-semibold text-ink/60">{header}</th>)}</tr></thead>
                  <tbody>{(preview.sampleRows ?? []).map((row, index) => (
                    <tr key={index} className="border-b border-forest/5 last:border-0">
                      {preview.headers?.map((_, column) => <td key={column} className="max-w-48 truncate px-2 py-2 text-ink/70">{row[column] || "—"}</td>)}
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        <button type="submit" disabled={pending || !preview?.headers} className="rounded-full bg-forest px-5 py-2.5 text-sm font-medium text-white disabled:cursor-not-allowed disabled:opacity-50">
          {pending ? "Memproses..." : "Impor produk"}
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
