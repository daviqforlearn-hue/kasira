import { createClient } from "@/lib/supabase/server";
import { getCurrentRole } from "@/lib/auth-role";

function csvCell(v: unknown) {
  const raw = v === null || v === undefined ? "" : String(v);
  const safe = /^[\t\r ]*[=+\-@]/.test(raw) ? "'" + raw : raw;
  return /[",\n\r]/.test(safe) ? '"' + safe.replace(/"/g, '""') + '"' : safe;
}

export async function GET(req: Request) {
  const me = await getCurrentRole();
  if (!me || me.role === "kasir" || me.role === "pelanggan") return new Response("Forbidden", { status: 403 });
  const supabase = createClient();
  const rawDays = new URL(req.url).searchParams.get("days") ?? "30";
  const allHistory = rawDays === "all";
  const days = Math.min(Math.max(Number(rawDays) || 30, 1), 365);
  const since = new Date();
  since.setDate(since.getDate() - days);
  const rows: unknown[][] = [[
    "struk", "tanggal", "metode", "barang", "qty_awal", "qty_retur",
    "qty_bersih", "harga", "subtotal_awal", "subtotal_retur",
    "subtotal_bersih", "total_struk_bersih",
  ]];
  const pageSize = 300;
  let exportedSales = 0;

  for (let offset = 0; ; offset += pageSize) {
    let query = supabase
      .from("sales")
      .select("id, paid_at, method, total, sale_items(id, name, qty, price, subtotal)")
      .eq("store_id", me.storeId)
      .eq("status", "selesai")
      .order("paid_at")
      .order("id")
      .range(offset, offset + pageSize - 1);
    if (!allHistory) query = query.gte("paid_at", since.toISOString());
    const { data: sales, error: salesError } = await query;
    if (salesError) return new Response("Gagal membaca riwayat penjualan.", { status: 500 });
    if (!sales?.length) break;
    exportedSales += sales.length;
    if (exportedSales > 50000) return new Response("Ekspor melebihi batas 50.000 transaksi. Gunakan rentang tanggal yang lebih kecil.", { status: 413 });

    const { data: returnRows, error: returnError } = await supabase
      .from("sale_returns")
      .select("sale_id, refund_amount, status, sale_return_items(sale_item_id, quantity, subtotal)")
      .eq("store_id", me.storeId)
      .in("sale_id", sales.map((sale) => sale.id));
    if (returnError) return new Response("Gagal membaca data retur.", { status: 500 });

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

    for (const sale of sales) {
      const items = (sale.sale_items ?? []) as { id: string; name: string; qty: number; price: number; subtotal: number }[];
      const netTotal = Number(sale.total) - (refundsBySale.get(sale.id) ?? 0);
      for (const item of items) {
        const returned = returnedByLine.get(item.id) ?? { qty: 0, subtotal: 0 };
        rows.push([
          sale.id.slice(0, 8).toUpperCase(),
          sale.paid_at ? new Date(sale.paid_at).toLocaleString("id-ID") : "",
          sale.method, item.name, item.qty, returned.qty,
          Math.max(0, Number(item.qty) - returned.qty), item.price,
          item.subtotal, returned.subtotal,
          Math.max(0, Number(item.subtotal) - returned.subtotal), netTotal,
        ]);
      }
    }
    if (sales.length < pageSize) break;
  }

  const csv = "\uFEFF" + rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
  const filename = allHistory ? "riwayat-penjualan-semua.csv" : "penjualan-" + days + "-hari.csv";
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="' + filename + '"',
      "Cache-Control": "private, no-store",
    },
  });
}
