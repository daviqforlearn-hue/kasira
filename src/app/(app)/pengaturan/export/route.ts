import { createClient } from "@/lib/supabase/server";
import { getCurrentRole } from "@/lib/auth-role";
import { createXlsx } from "@/lib/xlsx";

function csvCell(v: unknown) {
  const raw = v === null || v === undefined ? "" : String(v);
  const safe = /^[\t\r ]*[=+\-@]/.test(raw) ? "'" + raw : raw;
  return /[",\n\r]/.test(safe) ? '"' + safe.replace(/"/g, '""') + '"' : safe;
}

// Unduh seluruh daftar barang aktif dan nonaktif, termasuk kategori dan batas stok.
export async function GET(req: Request) {
  const me = await getCurrentRole();
  if (!me || me.role === "kasir" || me.role === "pelanggan") return new Response("Forbidden", { status: 403 });
  const format = new URL(req.url).searchParams.get("format") === "xlsx" ? "xlsx" : "csv";
  const supabase = createClient();
  const [{ data: categories, error: categoryError }] = await Promise.all([
    supabase.from("product_categories").select("id, name").eq("store_id", me.storeId),
  ]);
  if (categoryError) return new Response("Gagal membaca kategori.", { status: 500 });
  const categoryNames = new Map((categories ?? []).map((item) => [item.id, item.name]));
  const rows: unknown[][] = [[
    "barcode", "nama", "kategori", "harga_jual", "harga_modal", "stok",
    "stok_minimum", "status", "dibuat",
  ]];
  const pageSize = 500;
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await supabase
      .from("products")
      .select("id, sku, name, category_id, price, cost, stock, min_stock, active, created_at")
      .eq("store_id", me.storeId)
      .order("name")
      .order("id")
      .range(offset, offset + pageSize - 1);
    if (error) return new Response("Gagal membaca daftar produk.", { status: 500 });
    for (const p of data ?? []) {
      rows.push([
        p.sku, p.name, p.category_id ? categoryNames.get(p.category_id) ?? "" : "",
        p.price, p.cost, p.stock, p.min_stock, p.active ? "aktif" : "nonaktif",
        p.created_at ? new Date(p.created_at).toLocaleString("id-ID") : "",
      ]);
    }
    if (!data || data.length < pageSize) break;
  }
  if (format === "xlsx") {
    const workbook = createXlsx(rows as (string | number | null)[][], "Produk");
    return new Response(new Uint8Array(workbook), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": 'attachment; filename="daftar-produk-lengkap.xlsx"',
        "Cache-Control": "private, no-store",
      },
    });
  }
  const csv = "\uFEFF" + rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="daftar-produk-lengkap.csv"',
      "Cache-Control": "private, no-store",
    },
  });
}
