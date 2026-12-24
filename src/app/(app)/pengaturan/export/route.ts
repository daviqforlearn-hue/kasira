import { createClient } from "@/lib/supabase/server";
import { getCurrentRole } from "@/lib/auth-role";

function csvCell(v: unknown) {
  const raw = v === null || v === undefined ? "" : String(v);
  // Prevent spreadsheet formula injection from user-controlled text fields.
  const s = /^[\t\r ]*[=+\-@]/.test(raw) ? `'${raw}` : raw;
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

// Unduh daftar barang toko (FR-025)
export async function GET() {
  const me = await getCurrentRole();
  if (!me || me.role === "kasir" || me.role === "pelanggan") return new Response("Forbidden", { status: 403 });
  const supabase = createClient();
  const { data } = await supabase
    .from("products")
    .select("sku, name, price, cost, stock, created_at")
    .order("name");

  const rows: unknown[][] = [["barcode", "nama", "harga_jual", "harga_modal", "stok", "dibuat"]];
  for (const p of data ?? []) {
    rows.push([p.sku, p.name, p.price, p.cost, p.stock, new Date(p.created_at).toLocaleString("id-ID")]);
  }

  // BOM agar Excel membaca karakter Indonesia dengan benar
  const csv = "\uFEFF" + rows.map((r) => r.map(csvCell).join(",")).join("\n");
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="daftar-barang.csv"',
    },
  });
}
