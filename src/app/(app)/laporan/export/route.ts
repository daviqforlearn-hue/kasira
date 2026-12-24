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
    .select("id, paid_at, method, total, sale_items(name, qty, price, subtotal)")
    .gte("paid_at", since.toISOString())
    .eq("status", "selesai")
    .order("paid_at");

  const rows: unknown[][] = [["struk", "tanggal", "metode", "barang", "qty", "harga", "subtotal", "total_struk"]];
  for (const s of data ?? []) {
    const items = (s.sale_items ?? []) as { name: string; qty: number; price: number; subtotal: number }[];
    for (const it of items) {
      rows.push([
        s.id.slice(0, 8).toUpperCase(),
        s.paid_at ? new Date(s.paid_at).toLocaleString("id-ID") : "",
        s.method,
        it.name,
        it.qty,
        it.price,
        it.subtotal,
        s.total,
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
