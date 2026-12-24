import { createClient } from "@/lib/supabase/server";
import { getCurrentRole } from "@/lib/auth-role";

function csvCell(v: unknown) {
  const raw = v === null || v === undefined ? "" : String(v);
  // Prevent spreadsheet formula injection from user-controlled text fields.
  const s = /^[\t\r ]*[=+\-@]/.test(raw) ? `'${raw}` : raw;
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export async function GET(req: Request) {
  const me = await getCurrentRole();
  if (!me || me.role === "kasir" || me.role === "pelanggan") return new Response("Forbidden", { status: 403 });
  const supabase = createClient();
  const days = Math.min(Math.max(Number(new URL(req.url).searchParams.get("days")) || 30, 1), 365);
  const since = new Date();
  since.setDate(since.getDate() - days);

  const { data } = await supabase
    .from("sales")
    .select("id, paid_at, method, total, sale_items(id, name, qty, price, subtotal)")
    .gte("paid_at", since.toISOString())
    .eq("status", "selesai")
    .order("paid_at");

  const sales = data ?? [];
  const { data: returnRows } = sales.length
    ? await supabase
        .from("sale_returns")
        .select("sale_id, refund_amount, status, sale_return_items(sale_item_id, quantity, subtotal)")
        .in("sale_id", sales.map((sale) => sale.id))
    : { data: [] };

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

  const rows: unknown[][] = [[
    "struk", "tanggal", "metode", "barang", "qty_awal", "qty_retur",
    "qty_bersih", "harga", "subtotal_awal", "subtotal_retur",
    "subtotal_bersih", "total_struk_bersih",
  ]];
  for (const sale of sales) {
    const items = (sale.sale_items ?? []) as { id: string; name: string; qty: number; price: number; subtotal: number }[];
    const netTotal = Number(sale.total) - (refundsBySale.get(sale.id) ?? 0);
    for (const item of items) {
      const returned = returnedByLine.get(item.id) ?? { qty: 0, subtotal: 0 };
      rows.push([
        sale.id.slice(0, 8).toUpperCase(),
        sale.paid_at ? new Date(sale.paid_at).toLocaleString("id-ID") : "",
        sale.method,
        item.name,
        item.qty,
        returned.qty,
        Math.max(0, Number(item.qty) - returned.qty),
        item.price,
        item.subtotal,
        returned.subtotal,
        Math.max(0, Number(item.subtotal) - returned.subtotal),
        netTotal,
      ]);
    }
  }

  // BOM agar Excel membaca karakter Indonesia dengan benar
  const csv = "\uFEFF" + rows.map((r) => r.map(csvCell).join(",")).join("\n");
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="penjualan-${days}-hari.csv"`,
    },
  });
}
