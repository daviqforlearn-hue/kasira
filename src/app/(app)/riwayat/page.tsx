import Link from "next/link";
import { redirect } from "next/navigation";
import { defaultReportDates, isValidDateOnly, wibDateRange } from "@/lib/report-filters";
import { createClient } from "@/lib/supabase/server";
import { adminClient } from "@/lib/supabase/admin";
import { getCurrentRole, getActiveBranchId } from "@/lib/auth-role";
import { rupiah } from "@/lib/format";
import { requestCancel, cancelSale, resolveCancel, requestSaleReturn, resolveSaleReturn } from "@/app/actions";

const methodLabel: Record<string, string> = { tunai: "Tunai", transfer: "Transfer", qris: "QRIS", kartu: "Kartu" };
const statusInfo: Record<string, { text: string; cls: string }> = {
  menunggu_pembayaran: { text: "Menunggu pembayaran", cls: "bg-amber-100 text-amber-800" },
  selesai: { text: "Selesai", cls: "bg-sage text-forest" },
  menunggu_batal: { text: "Menunggu persetujuan batal", cls: "bg-amber-100 text-amber-800" },
  dibatalkan: { text: "Dibatalkan", cls: "bg-red-100 text-red-700" },
};
const input = "rounded-lg border border-forest/15 bg-white px-3 py-1.5 text-sm outline-none focus:border-forest";
type SaleLine = { id: string; product_id: string | null; name: string; qty: number; price: number; subtotal: number; discount_amount: number; line_total: number; product_serials?: { id: string; serial_number: string; status: string }[] };
type ReturnLine = { sale_item_id: string; product_name: string; quantity: number; condition: string; subtotal: number; sale_return_serials?: { serial_id: string; status: string }[] };
type ReturnRow = { id: string; status: string; reason: string; refund_amount: number; refund_method: string; refund_confirmed_at: string | null; created_at: string; sale_return_items?: ReturnLine[] };
type SaleHistoryRow = {
  id: string; subtotal: number; discount_amount: number; tax_rate: number; tax_amount: number;
  rounding_adjustment: number; customer_name: string; member_discount_percent: number;
  total: number; paid: number; change_amount: number; method: string; status: string;
  alasan_batal: string; created_at: string; paid_at: string | null; cashier_id: string | null;
  sale_items?: SaleLine[]; sale_returns?: ReturnRow[];
};


type HistoryParams = { q?: string; status?: string; from?: string; to?: string; page?: string };

export default async function RiwayatPage({ searchParams }: { searchParams?: HistoryParams }) {
  const me = await getCurrentRole();
  if (!me || !me.storeId || me.role === "pelanggan") redirect("/login");
  const isManager = me.role !== "kasir";
  const supabase = createClient();
  const branchId = await getActiveBranchId(me.storeId, me.userId);
  if (!branchId) throw new Error("Cabang aktif tidak ditemukan.");

  const q = (searchParams?.q ?? "").trim().toUpperCase();
  const validReceiptQuery = q === "" || /^[0-9A-F]{1,8}$/.test(q);
  const allowedStatuses = ["menunggu_pembayaran", "selesai", "menunggu_batal", "dibatalkan"];
  const status = allowedStatuses.includes(searchParams?.status ?? "") ? searchParams?.status ?? null : null;
  const fromParam = searchParams?.from ?? null;
  const toParam = searchParams?.to ?? null;
  const defaults = defaultReportDates();
  const hasDateFilter = !!fromParam || !!toParam;
  const validDates = !hasDateFilter || (isValidDateOnly(fromParam) && isValidDateOnly(toParam) && toParam >= fromParam);
  const range = hasDateFilter && validDates
    ? wibDateRange(fromParam!, toParam!)
    : !q && !hasDateFilter
      ? wibDateRange(defaults.from, defaults.to)
      : null;
  const page = q ? 0 : Math.max(0, Math.min(10000, Number.isSafeInteger(Number(searchParams?.page)) ? Number(searchParams?.page) : 0));
  const pageSize = 100;

  let sales: SaleHistoryRow[] = [];
  let hasNext = false;
  let searchError = "";
  if (!validReceiptQuery) searchError = "Nomor struk harus berupa 1–8 karakter angka/huruf A–F.";
  else if (!validDates) searchError = "Rentang tanggal tidak valid. Isi tanggal awal dan akhir yang benar.";
  else {
    let saleIds: string[] = [];
    let lookedUpForReturn = false;
    const { data: ids, error: searchFailure } = await supabase.rpc("search_sale_history", {
      p_store_id: me.storeId,
      p_branch_id: branchId,
      p_receipt_prefix: q || null,
      p_status: status,
      p_from: range?.start ?? null,
      p_to: range?.endExclusive ?? null,
      p_limit: me.role === "kasir" && q ? 1 : pageSize + 1,
      p_offset: page * pageSize,
    });
    if (searchFailure) searchError = "Gagal mencari riwayat transaksi. Coba muat ulang halaman.";
    else {
      saleIds = (ids ?? []).map((row: { sale_id: string }) => row.sale_id);
      hasNext = saleIds.length > pageSize;
    }

    if (!searchError && me.role === "kasir" && q && saleIds.length === 0 && (!status || status === "selesai")) {
      const { data: lookup, error: lookupError } = await supabase.rpc("lookup_receipt_for_return", {
        p_store_id: me.storeId,
        p_branch_id: branchId,
        p_receipt_prefix: q,
      });
      if (lookupError) searchError = "Struk tidak ditemukan atau tidak dapat diakses pada cabang ini.";
      else {
        saleIds = (lookup ?? []).map((row: { sale_id: string }) => row.sale_id);
        lookedUpForReturn = saleIds.length > 0;
      }
    }

    const visibleIds = saleIds.slice(0, me.role === "kasir" && q ? 1 : pageSize);
    if (!searchError && visibleIds.length > 0) {
      const saleReader = lookedUpForReturn ? adminClient() : supabase;
      let detailQuery = saleReader
        .from("sales")
        .select("id, cashier_id, subtotal, discount_amount, tax_rate, tax_amount, rounding_adjustment, customer_name, member_discount_percent, total, paid, change_amount, method, status, alasan_batal, created_at, paid_at, sale_items(id, product_id, name, qty, price, subtotal, discount_amount, line_total, product_serials(id, serial_number, status)), sale_returns(id, status, reason, refund_amount, refund_method, refund_confirmed_at, created_at, sale_return_items(sale_item_id, product_name, quantity, condition, subtotal, sale_return_serials(serial_id, status)))")
        .eq("store_id", me.storeId).eq("branch_id", branchId).in("id", visibleIds);
      if (status) detailQuery = detailQuery.eq("status", status);
      if (range?.start) detailQuery = detailQuery.gte("created_at", range.start);
      if (range?.endExclusive) detailQuery = detailQuery.lt("created_at", range.endExclusive);
      const { data, error } = await detailQuery.order("created_at", { ascending: false });
      if (error) searchError = "Gagal memuat detail transaksi.";
      else sales = (data ?? []) as unknown as SaleHistoryRow[];
    }
  }

  const pageParams = new URLSearchParams();
  if (q) pageParams.set("q", q);
  if (status) pageParams.set("status", status);
  if (fromParam) pageParams.set("from", fromParam);
  if (toParam) pageParams.set("to", toParam);
  const previousParams = new URLSearchParams(pageParams);
  previousParams.set("page", String(Math.max(0, page - 1)));
  const nextParams = new URLSearchParams(pageParams);
  nextParams.set("page", String(page + 1));

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Riwayat transaksi</h1>
        <p className="mt-1 text-sm text-ink/60">Cari nomor struk, filter status dan periode. Kasir melihat riwayat transaksinya sendiri dan dapat mencari satu struk tertentu untuk pengajuan retur.</p>
      </div>

      <form method="get" className="grid gap-3 rounded-2xl border border-forest/10 bg-white p-5 sm:grid-cols-2">
        <label className="grid gap-1 text-xs font-medium text-ink/60">Nomor struk (8 karakter pertama)<input name="q" value={q} maxLength={8} placeholder="Contoh: A1B2C3D4" className={input}/></label>
        <label className="grid gap-1 text-xs font-medium text-ink/60">Status<select name="status" defaultValue={status ?? ""} className={input}><option value="">Semua status</option><option value="menunggu_pembayaran">Menunggu pembayaran</option><option value="selesai">Selesai</option><option value="menunggu_batal">Menunggu persetujuan batal</option><option value="dibatalkan">Dibatalkan</option></select></label>
        <label className="grid gap-1 text-xs font-medium text-ink/60">Dari tanggal<input type="date" name="from" defaultValue={fromParam ?? ""} className={input}/></label>
        <label className="grid gap-1 text-xs font-medium text-ink/60">Sampai tanggal<input type="date" name="to" defaultValue={toParam ?? ""} min={fromParam ?? undefined} className={input}/></label>
        <div className="flex flex-wrap gap-2 sm:col-span-2"><button className="min-h-10 rounded-full bg-forest px-5 text-sm font-semibold text-white">Cari transaksi</button><Link href="/riwayat" className="inline-flex min-h-10 items-center rounded-full border border-forest/20 px-5 text-sm text-forest">Reset filter</Link></div>
      </form>

      {searchError && <p role="alert" className="rounded-xl border border-red-200 bg-white p-4 text-sm text-red-700">{searchError}</p>}
      {(!searchError && sales.length === 0) && (
        <p className="rounded-2xl border border-forest/10 bg-white px-5 py-10 text-center text-sm text-ink/50">
          Belum ada transaksi.
        </p>
      )}

      {sales.map((s) => {
        const st = statusInfo[s.status] ?? statusInfo.selesai;
        const saleItems = (s.sale_items ?? []) as SaleLine[];
        const returns = (s.sale_returns ?? []) as ReturnRow[];
        const canReturn = saleItems.some((line) => Number(line.qty) > (returns
          .filter((r) => r.status === "menunggu" || r.status === "disetujui")
          .flatMap((r) => r.sale_return_items ?? [])
          .filter((ri) => ri.sale_item_id === line.id)
          .reduce((total, ri) => total + Number(ri.quantity), 0)));
        const usedSerialIds = new Set(returns.filter((r) => r.status === "menunggu" || r.status === "disetujui").flatMap((r) => r.sale_return_items ?? []).flatMap((ri) => ri.sale_return_serials ?? []).map((serial) => serial.serial_id));
        const returnedByLine = new Map<string, number>();
        for (const r of returns) {
          if (r.status === "menunggu" || r.status === "disetujui") {
            for (const ri of r.sale_return_items ?? []) {
              returnedByLine.set(ri.sale_item_id, (returnedByLine.get(ri.sale_item_id) ?? 0) + Number(ri.quantity));
            }
          }
        }
        return (
          <article key={s.id} className="rounded-2xl border border-forest/10 bg-white">
            <header className="flex flex-wrap items-center justify-between gap-2 border-b border-forest/10 px-5 py-3 text-sm">
              <div>
                <p className="font-medium">
                  {new Date(s.paid_at ?? s.created_at).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" })}
                </p>
                <p className="text-xs text-ink/50">
                  Struk #{s.id.slice(0, 8).toUpperCase()} · {s.status === "menunggu_pembayaran" ? "Metode belum dipilih" : methodLabel[s.method] ?? s.method}
                  {s.customer_name ? ` · Member: ${s.customer_name} (${Number(s.member_discount_percent)}%)` : ""}
                </p>
                <span className={`mt-1 inline-block rounded-full px-2 py-0.5 text-xs ${st.cls}`}>{st.text}</span>
              </div>
              <div className="flex items-center gap-4">
                {s.status === "menunggu_pembayaran" ? (
                  <Link href="/kasir" className="text-sm text-forest underline underline-offset-4">Lanjutkan di kasir</Link>
                ) : (
                  isManager || s.cashier_id === me.userId
                    ? <Link href={`/riwayat/${s.id}`} className="text-sm text-forest underline underline-offset-4">Lihat struk</Link>
                    : <span className="text-xs text-ink/50">Struk ditemukan untuk retur</span>
                )}
                <p className={`text-base font-semibold ${s.status === "dibatalkan" ? "line-through text-ink/40" : ""}`}>
                  {rupiah(Number(s.total))}
                </p>
              </div>
            </header>

            <ul className="divide-y divide-forest/5 px-5 text-sm">
              {saleItems.map((it, i) => (
                <li key={i} className="flex justify-between gap-4 py-2">
                  <span>
                    {it.name} <span className="text-ink/50">× {it.qty}</span>
                  </span>
                  <span className="text-right">
                    {Number(it.discount_amount) > 0 && <span className="block text-xs text-ink/50 line-through">{rupiah(Number(it.subtotal))}</span>}
                    {rupiah(Number(it.line_total))}
                  </span>
                </li>
              ))}
            </ul>

            <div className="space-y-1 border-t border-forest/10 px-5 py-3 text-xs">
              <p className="flex justify-between"><span>Subtotal</span><span>{rupiah(Number(s.subtotal))}</span></p>
              {Number(s.discount_amount) > 0 && <p className="flex justify-between text-forest"><span>Diskon member</span><span>-{rupiah(Number(s.discount_amount))}</span></p>}
              {Number(s.tax_amount) > 0 && <p className="flex justify-between"><span>Pajak ({Number(s.tax_rate)}%)</span><span>{rupiah(Number(s.tax_amount))}</span></p>}
              {Number(s.rounding_adjustment) !== 0 && <p className="flex justify-between"><span>Pembulatan</span><span>{rupiah(Number(s.rounding_adjustment))}</span></p>}
              <p className="flex justify-between border-t border-forest/10 pt-2 font-semibold"><span>Total</span><span>{rupiah(Number(s.total))}</span></p>
              <footer className="flex justify-between text-ink/60">
                <span>Dibayar {rupiah(Number(s.paid))}</span>
                <span>Kembalian {rupiah(Number(s.change_amount))}</span>
              </footer>
            </div>

            {s.status === "selesai" && (isManager || s.cashier_id === me.userId) && (
              <div className="border-t border-forest/10 px-5 py-3">
                <form action={isManager ? cancelSale : requestCancel} className="flex flex-wrap gap-2">
                  <input type="hidden" name="id" value={s.id} />
                  <input name="alasan" required placeholder="Alasan pembatalan" className={`${input} flex-1`} />
                  <button className="rounded-full border border-red-700 px-4 py-1.5 text-sm text-red-700">
                    {isManager ? "Batalkan transaksi" : "Ajukan pembatalan"}
                  </button>
                </form>
              </div>
            )}

            {s.status === "menunggu_batal" && (
              <div className="space-y-3 border-t border-forest/10 px-5 py-3 text-sm">
                <p className="text-ink/70">Alasan: {s.alasan_batal || "-"}</p>
                {isManager ? (
                  <div className="flex gap-2">
                    <form action={resolveCancel}>
                      <input type="hidden" name="id" value={s.id} />
                      <input type="hidden" name="setuju" value="1" />
                      <button className="rounded-full bg-forest px-4 py-1.5 text-white">Setujui batal</button>
                    </form>
                    <form action={resolveCancel}>
                      <input type="hidden" name="id" value={s.id} />
                      <input type="hidden" name="setuju" value="0" />
                      <button className="rounded-full border border-forest px-4 py-1.5 text-forest">Tolak</button>
                    </form>
                  </div>
                ) : (
                  <p className="text-ink/60">Menunggu persetujuan pemilik atau admin.</p>
                )}
              </div>
            )}

            {returns.length > 0 && (
              <div className="space-y-3 border-t border-forest/10 px-5 py-3 text-sm">
                <h3 className="font-semibold">Riwayat retur</h3>
                {returns.map((ret) => (
                  <div key={ret.id} className="rounded-xl bg-sand/50 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-medium">
                        {ret.status === "menunggu" ? "Menunggu persetujuan" : ret.status === "disetujui" ? "Disetujui" : "Ditolak"}
                      </span>
                      <span>{rupiah(Number(ret.refund_amount))} · {methodLabel[ret.refund_method] ?? ret.refund_method}</span>
                    </div>
                    <p className="mt-1 text-xs text-ink/60">Alasan: {ret.reason}</p>
                    <ul className="mt-2 space-y-1 text-xs text-ink/70">
                      {(ret.sale_return_items ?? []).map((line, index) => (
                        <li key={index}>
                          {line.product_name} × {line.quantity} · {line.condition === "layak_jual" ? "Layak jual" : "Rusak"} · {rupiah(Number(line.subtotal))}
                        </li>
                      ))}
                    </ul>
                    {ret.status === "menunggu" && isManager && (
                      <div className="mt-3 flex flex-wrap items-end gap-3">
                        <form action={resolveSaleReturn} className="space-y-2">
                          <input type="hidden" name="return_id" value={ret.id} />
                          <input type="hidden" name="approve" value="1" />
                          {ret.refund_method !== "tunai" && (
                            <label className="flex max-w-md items-start gap-2 text-xs text-ink/70">
                              <input type="checkbox" name="refund_confirmed" value="1" required className="mt-0.5" />
                              Saya sudah memastikan dana {methodLabel[ret.refund_method] ?? ret.refund_method} sebesar {rupiah(Number(ret.refund_amount))} dikembalikan kepada pelanggan.
                            </label>
                          )}
                          <button className="rounded-full bg-forest px-3 py-1.5 text-xs text-white">Setujui retur</button>
                        </form>
                        <form action={resolveSaleReturn}>
                          <input type="hidden" name="return_id" value={ret.id} />
                          <input type="hidden" name="approve" value="0" />
                          <button className="rounded-full border border-forest px-3 py-1.5 text-xs text-forest">Tolak</button>
                        </form>
                      </div>
                    )}
                    {ret.status === "disetujui" && ret.refund_confirmed_at && (
                      <p className="mt-2 text-xs text-ink/50">Pengembalian dana dikonfirmasi {new Date(ret.refund_confirmed_at).toLocaleString("id-ID")}.</p>
                    )}
                  </div>
                ))}
              </div>
            )}

            {s.status === "selesai" && canReturn && (
              <form action={requestSaleReturn} className="space-y-3 border-t border-forest/10 px-5 py-3">
                <input type="hidden" name="sale_id" value={s.id} />
                <div>
                  <h3 className="text-sm font-semibold">Ajukan retur sebagian</h3>
                  <p className="text-xs text-ink/60">Isi jumlah dan pilih nomor seri fisik yang dikembalikan. Persetujuan pemilik/admin diperlukan sebelum stok dan pengembalian dana diproses.</p>
                </div>
                <div className="space-y-2">
                  {saleItems.map((line) => {
                    const remaining = Math.max(0, Number(line.qty) - (returnedByLine.get(line.id) ?? 0));
                    if (remaining <= 0) return null;
                    const availableSerials = (line.product_serials ?? []).filter((serial) => serial.status === "sold" && !usedSerialIds.has(serial.id));
                    return (
                      <div key={line.id} className="grid grid-cols-1 gap-2 rounded-lg border border-forest/10 p-3 sm:grid-cols-[1fr_90px_130px] sm:items-center">
                        <div className="min-w-0">
                          <p className="font-medium">{line.name}</p>
                          <p className="text-xs text-ink/50">Dibeli {line.qty} · Sisa dapat diretur {remaining}</p>
                        </div>
                        <input type="number" name={"qty_" + line.id} min="0" max={remaining} defaultValue="0" className={input} aria-label={"Jumlah retur " + line.name} />
                        <select name={"condition_" + line.id} defaultValue="layak_jual" className={input} aria-label={"Kondisi " + line.name}>
                          <option value="layak_jual">Layak jual</option>
                          <option value="rusak">Rusak</option>
                        </select>
                        {(line.product_serials?.length ?? 0) > 0 && <div className="sm:col-span-3 rounded-lg bg-slate-50 p-3">
                          <p className="mb-2 text-xs font-semibold">Pilih serial unit yang benar-benar dikembalikan (jumlah harus sama dengan kuantitas retur).</p>
                          <div className="flex flex-wrap gap-3">{availableSerials.map((serial) => <label key={serial.id} className="flex items-center gap-2 text-xs"><input type="checkbox" name={"serials_" + line.id} value={serial.id} className="h-4 w-4 accent-forest"/><span className="font-mono">{serial.serial_number}</span></label>)}</div>
                          {availableSerials.length === 0 && <p className="text-xs text-ink/50">Tidak ada nomor seri terjual yang tersedia untuk retur.</p>}
                        </div>}
                      </div>
                    );
                  })}
                </div>
                <div className="flex flex-wrap gap-2">
                  <input name="reason" required maxLength={250} placeholder="Alasan retur" className={`${input} min-w-0 flex-1`} />
                  <button className="rounded-full border border-forest px-4 py-1.5 text-sm text-forest">Ajukan retur</button>
                </div>
              </form>
            )}
          </article>
        );
      })}
      {!searchError && (page > 0 || hasNext) && (
        <nav aria-label="Navigasi halaman riwayat" className="flex items-center justify-between border-t border-forest/10 pt-4">
          {page > 0 ? <Link href={`/riwayat?${previousParams.toString()}`} className="rounded-full border border-forest/20 px-4 py-2 text-sm text-forest">Sebelumnya</Link> : <span />}
          <span className="text-xs text-ink/50">Halaman {page + 1}</span>
          {hasNext ? <Link href={`/riwayat?${nextParams.toString()}`} className="rounded-full border border-forest/20 px-4 py-2 text-sm text-forest">Berikutnya</Link> : <span />}
        </nav>
      )}
    </div>
  );
}
