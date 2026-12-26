import { createClient } from "@/lib/supabase/server";
import { getCurrentRole } from "@/lib/auth-role";

function csvCell(v: unknown) {
  const raw = v === null || v === undefined ? "" : String(v);
  const safe = /^[\\t\\r ]*[=+\\-@]/.test(raw) ? "'" + raw : raw;
  return /[",\\n\\r]/.test(safe) ? '"' + safe.replace(/"/g, '""') + '"' : safe;
}

const header = [
  "struk", "tanggal", "metode", "pelanggan", "diskon_member_persen",
  "barang", "qty_awal", "qty_retur", "qty_bersih", "harga",
  "subtotal_awal", "diskon_barang", "subtotal_bersih_sebelum_pajak",
  "subtotal_struk", "diskon_member", "tarif_pajak", "nilai_pajak",
  "penyesuaian_pembulatan", "total_struk", "nilai_retur", "total_struk_bersih",
];

type SaleItem = {
  id: string; name: string; qty: number; price: number; subtotal: number;
  discount_amount: number; line_total: number;
};

export async function GET(req: Request) {
  const me = await getCurrentRole();
  if (!me || me.role === "kasir" || me.role === "pelanggan") return new Response("Forbidden", { status: 403 });
  const supabase = createClient();
  const rawDays = new URL(req.url).searchParams.get("days") ?? "30";
  const allHistory = rawDays === "all";
  const parsedDays = Number(rawDays);
  const days = allHistory ? 0 : Math.min(Math.max(Number.isFinite(parsedDays) ? parsedDays : 30, 1), 365);
  const since = new Date();
  if (!allHistory) since.setDate(since.getDate() - days);

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        controller.enqueue(encoder.encode("\\uFEFF" + header.map(csvCell).join(",") + "\\r\\n"));
        const pageSize = 250;
        for (let offset = 0; ; offset += pageSize) {
          let query = supabase
            .from("sales")
            .select("id, paid_at, method, subtotal, discount_amount, tax_rate, tax_amount, rounding_adjustment, customer_name, member_discount_percent, total, sale_items(id, name, qty, price, subtotal, discount_amount, line_total)")
            .eq("store_id", me.storeId)
            .eq("status", "selesai")
            .order("paid_at")
            .order("id")
            .range(offset, offset + pageSize - 1);
          if (!allHistory) query = query.gte("paid_at", since.toISOString());
          const { data: sales, error: salesError } = await query;
          if (salesError) throw new Error("Gagal membaca riwayat penjualan.");
          if (!sales?.length) break;

          const { data: returnRows, error: returnError } = await supabase
            .from("sale_returns")
            .select("sale_id, refund_amount, status, sale_return_items(sale_item_id, quantity, subtotal)")
            .eq("store_id", me.storeId)
            .in("sale_id", sales.map((sale) => sale.id));
          if (returnError) throw new Error("Gagal membaca data retur.");

          const refundsBySale = new Map<string, number>();
          const returnedByLine = new Map<string, { qty: number; subtotal: number }>();
          for (const ret of returnRows ?? []) {
            if (ret.status !== "disetujui") continue;
            refundsBySale.set(ret.sale_id, (refundsBySale.get(ret.sale_id) ?? 0) + Number(ret.refund_amount));
            for (const line of ret.sale_return_items ?? []) {
              const current = returnedByLine.get(line.sale_item_id) ?? { qty: 0, subtotal: 0 };
              current.qty += Number(line.quantity);
              current.subtotal += Number(line.subtotal);
              returnedByLine.set(line.sale_item_id, current);
            }
          }

          const lines: string[] = [];
          for (const sale of sales) {
            const items = (sale.sale_items ?? []) as SaleItem[];
            const refund = refundsBySale.get(sale.id) ?? 0;
            const netTotal = Number(sale.total) - refund;
            for (const item of items) {
              const returned = returnedByLine.get(item.id) ?? { qty: 0, subtotal: 0 };
              lines.push([
                sale.id.slice(0, 8).toUpperCase(),
                sale.paid_at ? new Date(sale.paid_at).toLocaleString("id-ID", { timeZone: "Asia/Jakarta" }) : "",
                sale.method, sale.customer_name, sale.member_discount_percent,
                item.name, item.qty, returned.qty,
                Math.max(0, Number(item.qty) - returned.qty), item.price,
                item.subtotal, item.discount_amount,
                Math.max(0, Number(item.line_total) - returned.subtotal),
                sale.subtotal, sale.discount_amount, sale.tax_rate, sale.tax_amount,
                sale.rounding_adjustment, sale.total, refund, netTotal,
              ].map(csvCell).join(","));
            }
          }
          if (lines.length) controller.enqueue(encoder.encode(lines.join("\\r\\n") + "\\r\\n"));
          if (sales.length < pageSize) break;
        }
        controller.close();
      } catch {
        controller.error(new Error("Ekspor gagal. Coba ulang atau gunakan rentang tanggal lebih kecil."));
      }
    },
  });

  const filename = allHistory ? "riwayat-penjualan-semua.csv" : "penjualan-" + days + "-hari.csv";
  return new Response(stream, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="' + filename + '"',
      "Cache-Control": "private, no-store",
    },
  });
}
