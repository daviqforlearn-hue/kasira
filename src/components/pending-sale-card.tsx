"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { confirmPendingSale, cancelPendingSale } from "@/app/actions";
import { rupiah } from "@/lib/format";

type PendingSale = {
  id: string;
  subtotal: number;
  discount_amount: number;
  tax_rate: number;
  tax_amount: number;
  rounding_adjustment: number;
  customer_name: string;
  member_discount_percent: number;
  total: number;
  created_at: string;
  expires_at: string;
  sale_items: { name: string; qty: number; price: number; subtotal: number; discount_amount: number; line_total: number }[];
};

export default function PendingSaleCard({ sale }: { sale: PendingSale }) {
  const router = useRouter();
  const [method, setMethod] = useState("tunai");
  const [paid, setPaid] = useState(String(Number(sale.total)));
  const [moneyReceived, setMoneyReceived] = useState(false);
  const [reason, setReason] = useState("");
  const [confirmedNoPayment, setConfirmedNoPayment] = useState(false);
  const [message, setMessage] = useState("");
  const [pending, startTransition] = useTransition();
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    const update = () => setNow(Date.now());
    update();
    const timer = setInterval(update, 15000);
    return () => clearInterval(timer);
  }, []);

  const expiresAt = new Date(sale.expires_at).getTime();
  const expired = now !== null && Number.isFinite(expiresAt) && expiresAt <= now;
  const remainingMinutes = now === null || !Number.isFinite(expiresAt)
    ? null
    : Math.max(0, Math.ceil((expiresAt - now) / 60000));
  const finalMinute = !expired && remainingMinutes !== null && remainingMinutes <= 1;
  const total = Number(sale.total);

  function confirmPayment() {
    const amount = method === "tunai" ? Number(paid) : total;
    if (!Number.isFinite(amount) || amount < total) {
      setMessage("Nominal pembayaran masih kurang atau tidak valid.");
      return;
    }
    if (!moneyReceived) {
      setMessage("Pastikan pembayaran benar-benar sudah diterima.");
      return;
    }

    setMessage("");
    startTransition(async () => {
      const result = await confirmPendingSale(sale.id, amount, method, true);
      if ("error" in result) {
        setMessage(result.error);
        return;
      }
      router.refresh();
    });
  }

  function cancelWithoutPayment() {
    if (!reason.trim()) {
      setMessage("Isi alasan pembatalan terlebih dahulu.");
      return;
    }
    if (!confirmedNoPayment) {
      setMessage("Centang konfirmasi bahwa uang belum diterima.");
      return;
    }

    setMessage("");
    startTransition(async () => {
      const result = await cancelPendingSale(sale.id, reason, true);
      if (result.error) {
        setMessage(result.error);
        return;
      }
      router.refresh();
    });
  }

  return (
    <article className="rounded-xl border border-amber-200 bg-white p-4 text-sm">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="font-semibold">Struk #{sale.id.slice(0, 8).toUpperCase()}</p>
          <p className="text-xs text-ink/60">
            Dibuat {new Date(sale.created_at).toLocaleString("id-ID", { dateStyle: "short", timeStyle: "short" })}
          </p>
        </div>
        <span className={expired ? "rounded-full bg-red-100 px-2 py-1 text-xs text-red-700" : "rounded-full bg-amber-100 px-2 py-1 text-xs text-amber-800"}>
          {now === null ? "Menunggu pembayaran" : expired ? "Melewati 15 menit" : `Sisa ${remainingMinutes} menit`}
        </span>
      </div>

      <ul className="my-3 space-y-1 border-y border-forest/10 py-3 text-xs">
        {sale.sale_items.map((item, index) => (
          <li key={index}>
            <div className="flex justify-between gap-3">
              <span>{item.name} × {item.qty}</span>
              <span>{rupiah(Number(item.subtotal))}</span>
            </div>
            {Number(item.discount_amount) > 0 && (
              <div className="flex justify-between text-ink/50">
                <span>Diskon barang</span><span>-{rupiah(Number(item.discount_amount))}</span>
              </div>
            )}
            <div className="flex justify-between font-medium">
              <span>Setelah diskon</span><span>{rupiah(Number(item.line_total))}</span>
            </div>
          </li>
        ))}
      </ul>
      {sale.customer_name && (
        <p className="mb-2 text-xs text-forest">Member: {sale.customer_name} · Diskon {Number(sale.member_discount_percent)}%</p>
      )}
      <div className="mb-3 space-y-1 border-t border-forest/10 pt-2 text-xs">
        <p className="flex justify-between"><span>Subtotal</span><span>{rupiah(Number(sale.subtotal))}</span></p>
        {Number(sale.discount_amount) > 0 && <p className="flex justify-between text-forest"><span>Diskon member</span><span>-{rupiah(Number(sale.discount_amount))}</span></p>}
        {Number(sale.tax_amount) > 0 && <p className="flex justify-between"><span>Pajak ({Number(sale.tax_rate)}%)</span><span>{rupiah(Number(sale.tax_amount))}</span></p>}
        {Number(sale.rounding_adjustment) !== 0 && <p className="flex justify-between"><span>Pembulatan</span><span>{rupiah(Number(sale.rounding_adjustment))}</span></p>}
        <p className="flex justify-between border-t border-forest/10 pt-2 text-sm font-semibold"><span>Total</span><span>{rupiah(total)}</span></p>
      </div>

      {(expired || finalMinute) && (
        <p role="alert" className={expired ? "mb-3 rounded-lg bg-red-50 p-3 text-xs text-red-800" : "mb-3 rounded-lg bg-amber-50 p-3 text-xs text-amber-900"}>
          {expired
            ? "Batas 15 menit sudah lewat. Lanjutkan hanya jika pembayaran memang sudah diterima. Jika belum, pastikan uang belum diterima sebelum membatalkan agar stok dilepas."
            : "Sisa waktu kurang dari satu menit. Sebelum transaksi dibatalkan otomatis, pastikan apakah uang sudah diterima: konfirmasi pembayaran jika sudah, atau centang konfirmasi uang belum diterima untuk membatalkan."}
        </p>
      )}

      <div className="space-y-2 border-t border-forest/10 pt-3">
        <label className="block text-xs font-medium">Konfirmasi pembayaran</label>
        <select value={method} onChange={(e) => setMethod(e.target.value)} className="w-full rounded-lg border border-forest/15 bg-white px-3 py-2">
          <option value="tunai">Tunai</option>
          <option value="transfer">Transfer</option>
          <option value="qris">QRIS</option>
          <option value="kartu">Kartu</option>
        </select>
        {method === "tunai" && (
          <input
            type="number"
            min={total}
            value={paid}
            onChange={(e) => setPaid(e.target.value)}
            placeholder="Uang diterima"
            className="w-full rounded-lg border border-forest/15 px-3 py-2"
          />
        )}
        <label className="flex items-start gap-2 text-xs leading-5 text-ink/70">
          <input type="checkbox" checked={moneyReceived} onChange={(e) => setMoneyReceived(e.target.checked)} className="mt-1" />
          Saya memastikan uang atau dana pembayaran sudah benar-benar diterima.
        </label>
        <button
          type="button"
          onClick={confirmPayment}
          disabled={pending || !moneyReceived}
          className="w-full rounded-full bg-forest px-4 py-2 font-medium text-white disabled:opacity-50"
        >
          {pending ? "Memproses..." : "Konfirmasi pembayaran"}
        </button>
      </div>

      <div className="mt-3 space-y-2 border-t border-forest/10 pt-3">
        <label className="block text-xs font-medium">Batalkan dan lepaskan stok</label>
        <input
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          maxLength={250}
          placeholder="Alasan pembatalan"
          className="w-full rounded-lg border border-forest/15 px-3 py-2"
        />
        <label className="flex items-start gap-2 text-xs leading-5 text-ink/70">
          <input type="checkbox" checked={confirmedNoPayment} onChange={(e) => setConfirmedNoPayment(e.target.checked)} className="mt-1" />
          Saya memastikan uang belum diterima dan stok boleh dilepas.
        </label>
        <button
          type="button"
          onClick={cancelWithoutPayment}
          disabled={pending || !confirmedNoPayment || !reason.trim()}
          className="w-full rounded-full border border-red-700 px-4 py-2 font-medium text-red-700 disabled:opacity-50"
        >
          {pending ? "Memproses..." : "Batalkan transaksi"}
        </button>
      </div>

      {message && <p role="alert" className="mt-3 text-xs text-red-700">{message}</p>}
    </article>
  );
}
