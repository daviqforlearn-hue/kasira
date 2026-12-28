"use server";

import { revalidatePath } from "next/cache";
import { createHash, randomBytes } from "node:crypto";
import { redirect } from "next/navigation";
import { cookies, headers } from "next/headers";
import { IDLE_ACTIVITY_COOKIE } from "@/lib/idle-session";
import { createClient } from "@/lib/supabase/server";
import { adminClient } from "@/lib/supabase/admin";
import { getCurrentRole, getActiveBranchId } from "@/lib/auth-role";
import { logActivity } from "@/lib/log";
import { readXlsx } from "@/lib/xlsx";

export type CheckoutItem = { product_id: string; qty: number };
export type AuthResult = { error?: string; info?: string };
export type ShiftActionResult = { error?: string; info?: string; needsNote?: boolean; expectedCash?: number; difference?: number };

const LOGO_MAX_BYTES = 150 * 1024;

export async function logout() {
  const supabase = createClient();
  const { error } = await supabase.auth.signOut();
  if (error) throw new Error("Sesi belum dapat diakhiri. Periksa koneksi lalu coba keluar lagi.");
  cookies().delete(IDLE_ACTIVITY_COOKIE);
  redirect("/login");
}

export async function createProduct(formData: FormData) {
  const me = await getCurrentRole();
  if (!me || me.role === "kasir" || me.role === "pelanggan") throw new Error("Tidak punya akses");
  const supabase = createClient();
  const store = { id: me.storeId };

  const name = String(formData.get("name") ?? "").trim();
  const skuInput = String(formData.get("sku") ?? "").trim();
  const price = Number(formData.get("price") ?? 0);
  const cost = Number(formData.get("cost") ?? 0);
  const stock = Number(formData.get("stock") ?? 0);
  const minStock = Number(formData.get("min_stock") ?? 0);
  const variantLabel = String(formData.get("variant_label") ?? "").trim();
  const expiryRaw = String(formData.get("expiry_date") ?? "").trim();
  const warrantyRaw = String(formData.get("warranty_months") ?? "").trim();
  const expiryDate = expiryRaw || null;
  const warrantyMonths = warrantyRaw === "" ? null : Number(warrantyRaw);
  const trackSerials = formData.get("track_serials") === "on";
  if (variantLabel.length > 120) throw new Error("Varian maksimal 120 karakter");
  if (expiryDate && (!/^\d{4}-\d{2}-\d{2}$/.test(expiryDate) || Number.isNaN(Date.parse(expiryDate)))) throw new Error("Tanggal kedaluwarsa tidak valid");
  if (warrantyMonths !== null && (!Number.isSafeInteger(warrantyMonths) || warrantyMonths < 0 || warrantyMonths > 120)) throw new Error("Garansi harus 0 sampai 120 bulan");
  const categoryRaw = String(formData.get("category_id") ?? "").trim();
  const categoryId = categoryRaw || null;
  if (categoryId && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(categoryId)) throw new Error("Kategori tidak valid");
  if (!name || name.length > 150) throw new Error("Nama produk wajib diisi (maksimal 150 karakter)");
  if (skuInput.length > 64) throw new Error("SKU maksimal 64 karakter");
  if (!Number.isFinite(price) || price < 0 || !Number.isFinite(cost) || cost < 0) {
    throw new Error("Harga jual dan modal harus angka positif atau nol");
  }
  if (!Number.isSafeInteger(stock) || stock < 0) throw new Error("Stok awal harus bilangan bulat nol atau lebih");
  if (!Number.isSafeInteger(minStock) || minStock < 0 || minStock > 1000000000) throw new Error("Stok minimum harus bilangan bulat 0 sampai 1.000.000.000");
  // SKU kosong dibuat unik agar produk tanpa barcode tidak bentrok dengan produk lain.
  const sku = skuInput || `AUTO-${crypto.randomUUID()}`;
  const { error } = await supabase.from("products").insert({
    store_id: store.id,
    sku,
    name,
    price,
    cost,
    stock,
    min_stock: minStock,
    category_id: categoryId,
    variant_label: variantLabel,
    expiry_date: expiryDate,
    warranty_months: warrantyMonths,
    track_serials: trackSerials,
  });
  if (error?.code === "23505") throw new Error("Barcode / SKU sudah digunakan di toko ini.");
  if (error) throw new Error(error.message);
  await logActivity("tambah_produk", { barang: name });
  revalidatePath("/produk");
  revalidatePath("/kasir");
}

export async function updateProduct(formData: FormData) {
  const me = await getCurrentRole();
  if (!me || me.role === "kasir" || me.role === "pelanggan") throw new Error("Tidak punya akses");
  const supabase = createClient();
  const id = String(formData.get("id"));
  const name = String(formData.get("name") ?? "").trim();
  const price = Number(formData.get("price") ?? 0);
  const cost = Number(formData.get("cost") ?? 0);
  const minStock = Number(formData.get("min_stock") ?? 0);
  const variantLabel = String(formData.get("variant_label") ?? "").trim();
  const expiryRaw = String(formData.get("expiry_date") ?? "").trim();
  const warrantyRaw = String(formData.get("warranty_months") ?? "").trim();
  const expiryDate = expiryRaw || null;
  const warrantyMonths = warrantyRaw === "" ? null : Number(warrantyRaw);
  const trackSerials = formData.get("track_serials") === "on";
  if (variantLabel.length > 120) throw new Error("Varian maksimal 120 karakter");
  if (expiryDate && (!/^\d{4}-\d{2}-\d{2}$/.test(expiryDate) || Number.isNaN(Date.parse(expiryDate)))) throw new Error("Tanggal kedaluwarsa tidak valid");
  if (warrantyMonths !== null && (!Number.isSafeInteger(warrantyMonths) || warrantyMonths < 0 || warrantyMonths > 120)) throw new Error("Garansi harus 0 sampai 120 bulan");
  const categoryRaw = String(formData.get("category_id") ?? "").trim();
  const categoryId = categoryRaw || null;
  if (categoryId && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(categoryId)) throw new Error("Kategori tidak valid");
  const skuInput = String(formData.get("sku") ?? "").trim();
  const sku = skuInput || `AUTO-${crypto.randomUUID()}`;
  if (!name || name.length > 150) throw new Error("Nama produk wajib diisi (maksimal 150 karakter)");
  if (!Number.isFinite(price) || price < 0 || !Number.isFinite(cost) || cost < 0) {
    throw new Error("Harga jual dan modal harus angka positif atau nol");
  }
  if (sku.length > 64) throw new Error("SKU maksimal 64 karakter");
  if (!Number.isSafeInteger(minStock) || minStock < 0 || minStock > 1000000000) throw new Error("Stok minimum harus bilangan bulat 0 sampai 1.000.000.000");

  const { data: old } = await supabase.from("products").select("name, price").eq("id", id).maybeSingle();
  const { error } = await supabase
    .from("products")
    .update({
      sku,
      name,
      price,
      cost,
      min_stock: minStock,
      category_id: categoryId,
      variant_label: variantLabel,
      expiry_date: expiryDate,
      warranty_months: warrantyMonths,
      track_serials: trackSerials,
    })
    .eq("id", id);
  if (error?.code === "23505") throw new Error("Barcode / SKU sudah digunakan di toko ini.");
  if (error) throw new Error(error.message);

  if (old && Number(old.price) !== price) {
    await logActivity("ubah_harga", { barang: name, dari: Number(old.price), ke: price });
  }
  await logActivity("ubah_produk", { barang: name });
  revalidatePath("/produk");
  revalidatePath("/kasir");
}

export async function deleteProduct(formData: FormData) {
  const me = await getCurrentRole();
  if (!me || me.role === "kasir" || me.role === "pelanggan") throw new Error("Tidak punya akses");
  const id = String(formData.get("id") ?? "");
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    throw new Error("Produk tidak valid");
  }
  const supabase = createClient();
  const { data: old } = await supabase.from("products").select("name").eq("id", id).maybeSingle();
  const { error } = await supabase.from("products").update({ active: false }).eq("id", id);
  if (error) throw new Error(error.message);
  try { await logActivity("nonaktif_produk", { barang: old?.name ?? id }); } catch {}
  revalidatePath("/produk");
  revalidatePath("/kasir");
}

export async function activateProduct(formData: FormData) {
  const me = await getCurrentRole();
  if (!me || me.role === "kasir" || me.role === "pelanggan") throw new Error("Tidak punya akses");
  const id = String(formData.get("id") ?? "");
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    throw new Error("Produk tidak valid");
  }
  const supabase = createClient();
  const { data: old } = await supabase.from("products").select("name").eq("id", id).maybeSingle();
  const { error } = await supabase.from("products").update({ active: true }).eq("id", id);
  if (error) throw new Error(error.message);
  try { await logActivity("aktifkan_produk", { barang: old?.name ?? id }); } catch {}
  revalidatePath("/produk");
  revalidatePath("/kasir");
}

export async function restock(formData: FormData) {
  const me = await getCurrentRole();
  if (!me || me.role === "kasir" || me.role === "pelanggan") throw new Error("Tidak punya akses");

  const id = String(formData.get("id") ?? "");
  const add = Number(formData.get("qty") ?? 0);
  const note = String(formData.get("note") ?? "").trim() || "Penambahan stok manual";
  if (!id || !Number.isSafeInteger(add) || add <= 0 || add > 1000000) {
    throw new Error("Jumlah stok harus bilangan bulat positif yang valid");
  }
  if (note.length > 250) throw new Error("Alasan maksimal 250 karakter");

  const supabase = createClient();
  const { error } = await supabase.rpc("adjust_stock", {
    p_store_id: me.storeId,
    p_product_id: id,
    p_delta: add,
    p_note: note,
  });
  if (error) throw new Error(error.message);

  await logActivity("tambah_stok", { produk_id: id, jumlah: add, alasan: note });
  revalidatePath("/produk");
  revalidatePath("/kasir");
  revalidatePath("/stok");
}

export async function recordReceiptPrint(saleId: string): Promise<{ error?: string; isCopy?: boolean }> {
  const me = await getCurrentRole();
  if (!me || me.role === "pelanggan") return { error: "Akun ini tidak memiliki akses ke struk toko." };
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(saleId)) {
    return { error: "Nomor transaksi tidak valid." };
  }

  const supabase = createClient();
  const { data: sale, error: readError } = await supabase
    .from("sales")
    .select("id, status")
    .eq("id", saleId)
    .maybeSingle();
  if (readError || !sale || sale.status === "menunggu_pembayaran") return { error: "Transaksi tidak ditemukan, belum dibayar, atau akses ditolak." };

  try {
    const { data, error } = await adminClient().rpc("record_receipt_print", {
      p_sale_id: saleId,
    });
    if (error) return { error: "Status cetak struk belum dapat dicatat. Coba lagi." };
    return { isCopy: Number(data) > 1 };
  } catch {
    return { error: "Konfigurasi layanan cetak belum lengkap." };
  }
}

export async function openShift(formData: FormData): Promise<ShiftActionResult> {
  const me = await getCurrentRole();
  if (!me || me.role === "pelanggan") return { error: "Akun ini tidak memiliki akses shift toko." };
  const raw = String(formData.get("opening_cash") ?? "").trim();
  const openingCash = Number(raw);
  if (!raw || !Number.isFinite(openingCash) || openingCash < 0) {
    return { error: "Modal awal harus berupa angka nol atau lebih." };
  }

  const supabase = createClient();
  const { error } = await supabase.rpc("open_cashier_shift", {
    p_store_id: me.storeId,
    p_opening_cash: openingCash,
  });
  if (error) return { error: error.message };
  try { await logActivity("buka_shift", { modal_awal: openingCash }); } catch {}
  revalidatePath("/kasir");
  return { info: "Shift berhasil dibuka. Kasir sudah bisa mulai bertransaksi." };
}

export async function closeShift(formData: FormData): Promise<ShiftActionResult> {
  const me = await getCurrentRole();
  if (!me || me.role === "pelanggan") return { error: "Akun ini tidak memiliki akses shift toko." };
  const shiftId = String(formData.get("shift_id") ?? "");
  const raw = String(formData.get("closing_cash") ?? "").trim();
  const closingCash = Number(raw);
  const note = String(formData.get("note") ?? "").trim();
  if (!shiftId) return { error: "Shift tidak valid." };
  if (!raw || !Number.isFinite(closingCash) || closingCash < 0) {
    return { error: "Kas fisik harus berupa angka nol atau lebih." };
  }
  if (note.length > 250) return { error: "Keterangan maksimal 250 karakter." };

  const supabase = createClient();
  const { data, error } = await supabase.rpc("close_cashier_shift", {
    p_shift_id: shiftId,
    p_closing_cash: closingCash,
    p_note: note,
  });
  if (error) return { error: error.message };
  if (!data) return { error: "Server tidak mengembalikan hasil penutupan shift." };

  const result = data as { closed?: boolean; needs_note?: boolean; expected_cash?: number; difference?: number };
  const expectedCash = Number(result?.expected_cash ?? 0);
  const difference = Number(result?.difference ?? 0);
  if (result?.needs_note) {
    return {
      needsNote: true,
      expectedCash,
      difference,
      error: "Ada selisih kas. Isi keterangan sebelum shift dapat ditutup.",
    };
  }

  try {
    await logActivity("tutup_shift", {
      kas_fisik: closingCash,
      kas_seharusnya: expectedCash,
      selisih: difference,
      keterangan: note,
    });
  } catch {}
  revalidatePath("/kasir");
  revalidatePath("/riwayat");
  revalidatePath("/laporan");
  return {
    info: "Shift berhasil ditutup.",
    expectedCash,
    difference,
  };
}


export async function createPendingSale(
  items: CheckoutItem[],
  requestId: string,
  customerId?: string | null
): Promise<{ error: string } | { id: string }> {
  const me = await getCurrentRole();
  if (!me || me.role === "pelanggan") return { error: "Akun ini tidak memiliki akses kasir." };
  if (!Array.isArray(items) || items.length === 0 || items.length > 200) {
    return { error: "Keranjang kosong atau terlalu banyak item." };
  }
  if (items.some((item) => !item || typeof item.product_id !== "string"
    || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(item.product_id)
    || !Number.isSafeInteger(item.qty) || item.qty <= 0 || item.qty > 999999)) {
    return { error: "Data barang di keranjang tidak valid." };
  }
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(requestId)) {
    return { error: "Identitas transaksi tidak valid." };
  }
  if (customerId && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(customerId)) {
    return { error: "Data pelanggan tidak valid." };
  }

  const supabase = createClient();
  const { data, error } = await supabase.rpc("create_pending_sale", {
    p_items: items,
    p_store_id: me.storeId,
    p_idempotency_key: requestId,
    p_customer_id: customerId ?? null,
  });
  if (error) return { error: error.message };
  try { await logActivity("transaksi_menunggu_bayar", { struk: String(data).slice(0, 8).toUpperCase() }); } catch {}
  revalidatePath("/kasir");
  revalidatePath("/riwayat");
  revalidatePath("/produk");
  return { id: data as string };
}

export async function confirmPendingSale(
  saleId: string,
  paid: number,
  method: string,
  moneyReceived: boolean
): Promise<{ error: string } | { id: string }> {
  const me = await getCurrentRole();
  if (!me || me.role === "pelanggan") return { error: "Akun ini tidak memiliki akses kasir." };
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(saleId)) {
    return { error: "Nomor transaksi tidak valid." };
  }
  if (!Number.isFinite(paid) || paid < 0 || !["tunai", "transfer", "qris", "kartu"].includes(method)) {
    return { error: "Nominal atau metode pembayaran tidak valid." };
  }
  if (moneyReceived !== true) return { error: "Konfirmasi bahwa pembayaran sudah diterima." };

  const supabase = createClient();
  const { data, error } = await supabase.rpc("confirm_pending_sale", {
    p_sale_id: saleId,
    p_paid: paid,
    p_method: method,
    p_money_received: moneyReceived,
  });
  if (error) return { error: error.message };
  try { await logActivity("konfirmasi_pembayaran", { struk: String(data).slice(0, 8).toUpperCase(), metode: method, bayar: paid }); } catch {}
  revalidatePath("/kasir");
  revalidatePath("/riwayat");
  revalidatePath("/laporan");
  return { id: data as string };
}

export async function cancelPendingSale(
  saleId: string,
  reason: string,
  confirmedNoPayment: boolean
): Promise<{ error?: string; info?: string }> {
  const me = await getCurrentRole();
  if (!me || me.role === "pelanggan") return { error: "Akun ini tidak memiliki akses kasir." };
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(saleId)) {
    return { error: "Nomor transaksi tidak valid." };
  }
  const note = reason.trim();
  if (!note || note.length > 250) return { error: "Alasan pembatalan wajib diisi (maksimal 250 karakter)." };
  if (confirmedNoPayment !== true) return { error: "Pastikan uang belum diterima sebelum membatalkan." };

  const supabase = createClient();
  const { error } = await supabase.rpc("cancel_pending_sale", {
    p_sale_id: saleId,
    p_confirm_no_payment: confirmedNoPayment,
    p_reason: note,
  });
  if (error) return { error: error.message };
  try { await logActivity("batal_transaksi_menunggu", { struk: saleId.slice(0, 8).toUpperCase(), alasan: note }); } catch {}
  revalidatePath("/kasir");
  revalidatePath("/riwayat");
  revalidatePath("/produk");
  return { info: "Transaksi dibatalkan dan stok sudah dilepas." };
}

export async function checkout(
  items: CheckoutItem[],
  paid: number,
  method: string,
  requestId: string,
  customerId?: string | null
): Promise<{ error: string } | { id: string }> {
  const me = await getCurrentRole();
  if (!me || me.role === "pelanggan") return { error: "Akun ini tidak memiliki akses kasir." };
  if (!Array.isArray(items) || items.length === 0 || items.length > 200) return { error: "Keranjang kosong atau terlalu banyak item." };
  if (!Number.isFinite(paid) || paid < 0) return { error: "Nominal pembayaran tidak valid." };
  if (!["tunai", "transfer", "qris", "kartu"].includes(method)) return { error: "Metode pembayaran tidak valid." };
  if (items.some((item) => !item || typeof item.product_id !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(item.product_id) || !Number.isSafeInteger(item.qty) || item.qty <= 0 || item.qty > 999999)) return { error: "Data barang di keranjang tidak valid." };

  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(requestId)) {
    return { error: "Identitas transaksi tidak valid" };
  }
  if (customerId && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(customerId)) {
    return { error: "Data pelanggan tidak valid." };
  }
  const supabase = createClient();
  const { data, error } = await supabase.rpc("create_sale", {
    p_items: items,
    p_paid: paid,
    p_method: method,
    p_store_id: me.storeId,
    p_idempotency_key: requestId,
    p_customer_id: customerId ?? null,
  });
  if (error) return { error: error.message };
  await logActivity("penjualan", { struk: String(data).slice(0, 8).toUpperCase(), metode: method, bayar: paid });
  revalidatePath("/produk");
  revalidatePath("/laporan");
  return { id: data as string };
}

function parseJakartaDateTime(value: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
  if (!match) throw new Error("Format tanggal dan jam tidak valid.");

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const leapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const daysPerMonth = [31, leapYear ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

  if (year < 1 || month < 1 || month > 12 || day < 1 || day > daysPerMonth[month - 1] || hour > 23 || minute > 59) {
    throw new Error("Tanggal dan jam tidak valid.");
  }

  const date = new Date(`${value}:00+07:00`);
  if (!Number.isFinite(date.getTime())) throw new Error("Tanggal dan jam tidak valid.");
  return date;
}

function parsePromotionDate(value: string): Date {
  try {
    return parseJakartaDateTime(value);
  } catch {
    throw new Error("Tanggal event tidak valid.");
  }
}

export async function createPromotionEvent(formData: FormData) {
  const me = await getCurrentRole();
  if (!me || me.role === "kasir" || me.role === "pelanggan") throw new Error("Tidak punya akses.");
  const name = String(formData.get("name") ?? "").trim();
  const code = String(formData.get("code") ?? "").trim().toUpperCase();
  const percentRaw = String(formData.get("discount_percent") ?? "").trim();
  const percent = Number(percentRaw);
  const startsRaw = String(formData.get("starts_at") ?? "");
  const endsRaw = String(formData.get("ends_at") ?? "");
  const maxRaw = String(formData.get("max_redemptions") ?? "").trim();
  const maxRedemptions = maxRaw ? Number(maxRaw) : null;
  if (!name || name.length > 100) throw new Error("Nama event wajib diisi (maksimal 100 karakter).");
  if (!/^[A-Z0-9-]{3,20}$/.test(code)) throw new Error("Kode promo harus 3–20 karakter berupa huruf, angka, atau tanda hubung.");
  if (!percentRaw || !Number.isFinite(percent) || percent <= 0 || percent > 100) throw new Error("Diskon harus lebih dari 0 sampai 100 persen.");
  if (maxRedemptions !== null && (!Number.isSafeInteger(maxRedemptions) || maxRedemptions <= 0 || maxRedemptions > 10000000)) throw new Error("Batas penggunaan harus bilangan bulat positif.");
  const startsAt = parsePromotionDate(startsRaw);
  const endsAt = parsePromotionDate(endsRaw);
  if (endsAt <= startsAt) throw new Error("Waktu selesai harus setelah waktu mulai.");
  const supabase = createClient();
  const { error } = await supabase.from("promotion_events").insert({
    store_id: me.storeId, name, code, discount_percent: percent,
    starts_at: startsAt.toISOString(), ends_at: endsAt.toISOString(),
    max_redemptions: maxRedemptions, created_by: me.userId,
  });
  if (error?.code === "23505") throw new Error("Kode promo sudah digunakan di usaha ini.");
  if (error) throw new Error(error.message);
  try { await logActivity("buat_event_diskon", { nama: name, kode: code, diskon: percent }); } catch {}
  revalidatePath("/promosi");
  revalidatePath("/kasir");
}

export async function updatePromotionEvent(formData: FormData) {
  const me = await getCurrentRole();
  if (!me || me.role === "kasir" || me.role === "pelanggan") throw new Error("Tidak punya akses.");
  const id = String(formData.get("id") ?? "");
  const active = String(formData.get("active") ?? "") === "1";
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) throw new Error("Event tidak valid.");
  const supabase = createClient();
  const { error } = await supabase.from("promotion_events").update({ active }).eq("id", id).eq("store_id", me.storeId);
  if (error) throw new Error(error.message);
  try { await logActivity(active ? "aktifkan_event_diskon" : "nonaktifkan_event_diskon", { event_id: id }); } catch {}
  revalidatePath("/promosi");
  revalidatePath("/kasir");
}

export async function deletePromotionEvent(formData: FormData) {
  const me = await getCurrentRole();
  if (!me || me.role === "kasir" || me.role === "pelanggan") throw new Error("Tidak punya akses.");
  const id = String(formData.get("id") ?? "");
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) throw new Error("Event tidak valid.");
  const supabase = createClient();
  const { error } = await supabase.from("promotion_events").delete().eq("id", id).eq("store_id", me.storeId);
  if (error) throw new Error(error.message);
  try { await logActivity("hapus_event_diskon", { event_id: id }); } catch {}
  revalidatePath("/promosi");
  revalidatePath("/kasir");
}

export async function updateStore(formData: FormData) {
  const me = await getCurrentRole();
  if (!me || me.role === "pelanggan" || me.scope !== "store") throw new Error("Hanya pengelola tingkat toko yang dapat mengubah profil usaha");
  const name = String(formData.get("name") ?? "").trim();
  const address = String(formData.get("address") ?? "").trim();
  const paymentMethods = formData.getAll("payment_methods").map((value) => String(value));
  const businessType = String(formData.get("business_type") ?? "retail");
  if (!["retail", "rental"].includes(businessType)) throw new Error("Jenis usaha tidak valid");
  if (!name || name.length > 100) throw new Error("Nama toko wajib diisi (maksimal 100 karakter)");
  if (address.length > 250) throw new Error("Alamat maksimal 250 karakter");
  const allowedPaymentMethods = ["tunai", "kartu", "transfer", "qris"];
  if (paymentMethods.length < 1 || paymentMethods.some((method) => !allowedPaymentMethods.includes(method)) ||
      new Set(paymentMethods).size !== paymentMethods.length) {
    throw new Error("Pilih minimal satu metode pembayaran yang valid");
  }
  const taxEnabled = formData.get("tax_enabled") === "1";
  const taxRateRaw = String(formData.get("tax_rate") ?? "0").trim();
  const taxRate = Number(taxRateRaw);
  const roundingIncrement = Number(formData.get("rounding_increment") ?? 1);
  const roundingMode = String(formData.get("rounding_mode") ?? "nearest");
  if (!taxRateRaw || !Number.isFinite(taxRate) || taxRate < 0 || taxRate > 100) {
    throw new Error("Tarif pajak harus 0 sampai 100 persen");
  }
  if (![1, 10, 100, 500, 1000].includes(roundingIncrement)) {
    throw new Error("Kelipatan pembulatan tidak valid");
  }
  if (!["nearest", "up", "down"].includes(roundingMode)) {
    throw new Error("Mode pembulatan tidak valid");
  }

  const supabase = createClient();
  const patch: Record<string, unknown> = {
    name, address,
    payment_methods: paymentMethods,
    business_type: businessType,
    tax_enabled: taxEnabled,
    tax_rate: taxRate,
    rounding_increment: roundingIncrement,
    rounding_mode: roundingMode,
  };
  if (formData.get("hapus_logo") === "1") patch.logo_url = null;

  const logo = formData.get("logo");
  if (logo instanceof File && logo.size > 0) {
    if (logo.size > LOGO_MAX_BYTES) throw new Error("Ukuran logo maksimal 150 KB");
    if (!["image/png", "image/jpeg"].includes(logo.type)) throw new Error("Logo harus PNG atau JPG");
    const b64 = Buffer.from(await logo.arrayBuffer()).toString("base64");
    patch.logo_url = `data:${logo.type};base64,${b64}`;
  }

  const { error } = await supabase.from("stores").update(patch).eq("id", me.storeId);
  if (error) throw new Error(error.message);
  await logActivity("ubah_toko");
  revalidatePath("/pengaturan");
  revalidatePath("/riwayat");
}

export async function changePassword(formData: FormData): Promise<AuthResult> {
  const password = String(formData.get("password") ?? "");
  if (password.length < 8) return { error: "Kata sandi minimal 8 karakter" };
  const supabase = createClient();
  const { error } = await supabase.auth.updateUser({ password });
  if (error) return { error: error.message };
  return { info: "Kata sandi berhasil diubah" };
}

// Paid plan activation is intentionally not self-service until a verified billing workflow exists.
// Hapus akun: menghapus user auth, lalu toko, produk, dan penjualan ikut terhapus (cascade).
export async function deleteAccount(formData: FormData): Promise<AuthResult> {
  if (String(formData.get("confirm") ?? "") !== "HAPUS") {
    return { error: "Ketik HAPUS untuk mengonfirmasi" };
  }
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Sesi berakhir, silakan masuk lagi" };

  const { error } = await adminClient().auth.admin.deleteUser(user.id);
  if (error) return { error: error.message };

  await supabase.auth.signOut();
  redirect("/");
}

// Kelola pengguna: pemilik dan admin bisa menambah kasir; hanya pemilik bisa menambah admin.
export async function addStaff(formData: FormData): Promise<AuthResult> {
  const me = await getCurrentRole();
  if (!me || me.role === "pelanggan" || me.scope !== "store") return { error: "Hanya pemilik atau admin toko yang dapat mengelola akun staf." };

  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  const role = String(formData.get("role") ?? "kasir");
  const undang = formData.get("undang") === "1";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "Email staf tidak valid" };
  if (!["kasir", "admin"].includes(role)) return { error: "Peran tidak valid" };
  if (role === "admin" && me.role !== "pemilik") return { error: "Hanya pemilik yang bisa menambah admin" };
  if (!undang && password.length < 8) return { error: "Isi kata sandi sementara (min. 8 karakter) atau pilih kirim undangan" };

  const admin = adminClient();
  if (role === "kasir") {
    const { data: storePlan, error: planError } = await admin
      .from("stores")
      .select("plan")
      .eq("id", me.storeId)
      .single();
    if (planError || !storePlan) return { error: "Paket toko tidak dapat diverifikasi. Coba lagi." };
    if (storePlan.plan === "gratis") {
      const { count, error: countError } = await admin
        .from("store_members")
        .select("id", { count: "exact", head: true })
        .eq("store_id", me.storeId)
        .eq("role", "kasir")
        .eq("active", true);
      if (countError) return { error: "Batas kasir paket Gratis tidak dapat diverifikasi. Coba lagi." };
      if ((count ?? 0) >= 1) return { error: "Paket Gratis hanya mendukung 1 akun kasir aktif. Hubungi Kasira untuk mengajukan paket Toko." };
    }
  }
  let userId: string;
  if (undang) {
    const origin = process.env.NEXT_PUBLIC_SITE_URL ?? headers().get("origin");
    if (!origin) return { error: "Alamat aplikasi belum dikonfigurasi." };
    const callbackUrl = new URL("/auth/callback", origin);
    callbackUrl.searchParams.set("next", "/atur-sandi");
    const { data, error } = await admin.auth.admin.inviteUserByEmail(email, {
      redirectTo: callbackUrl.toString(),
      data: { staff: true },
    });
    if (error || !data.user) return { error: error?.message ?? "Gagal mengirim undangan" };
    userId = data.user.id;
  } else {
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { staff: true },
      app_metadata: { account_type: "staff" },
    });
    if (error || !data.user) return { error: error?.message ?? "Gagal membuat akun" };
    userId = data.user.id;
  }

  const { error: e2 } = await admin.from("store_members").insert({
    store_id: me.storeId,
    user_id: userId,
    email,
    role,
  });
  if (e2) {
    await admin.auth.admin.deleteUser(userId);
    return { error: e2.message };
  }
  await logActivity("tambah_staf", { email, peran: role, undangan: undang });
  revalidatePath("/pengaturan/pengguna");
  return { info: undang ? `Undangan dikirim ke ${email}` : `Akun ${email} ditambahkan` };
}

export async function updateStaff(formData: FormData) {
  const me = await getCurrentRole();
  if (!me || me.role === "pelanggan" || me.scope !== "store") throw new Error("Hanya pemilik atau admin toko yang dapat mengubah akun staf");
  const supabase = createClient();
  const id = String(formData.get("id"));
  const role = String(formData.get("role"));
  const active = formData.get("active") === "1";
  if (!["kasir", "admin"].includes(role)) throw new Error("Peran tidak valid");

  const { data: cur } = await supabase.from("store_members").select("role").eq("id", id).maybeSingle();
  if (!cur) throw new Error("Anggota tidak ditemukan");
  if (me.role !== "pemilik" && cur.role === "admin") {
    throw new Error("Hanya pemilik yang dapat mengubah akun admin");
  }
  if (role === "admin" && me.role !== "pemilik") {
    throw new Error("Hanya pemilik yang bisa menjadikan admin");
  }

  const { error } = await adminClient()
    .from("store_members")
    .update({ role, active })
    .eq("id", id)
    .eq("store_id", me.storeId);
  if (error) throw new Error(error.message);
  await logActivity("ubah_staf", { peran: role, aktif: active });
  revalidatePath("/pengaturan/pengguna");
}

export async function resetStaffPassword(formData: FormData) {
  const me = await getCurrentRole();
  if (!me || me.role === "pelanggan" || me.scope !== "store") throw new Error("Hanya pemilik atau admin toko yang dapat mereset kata sandi staf");
  const supabase = createClient();
  const id = String(formData.get("id"));
  const password = String(formData.get("password") ?? "");
  if (password.length < 8) throw new Error("Kata sandi minimal 8 karakter");

  const { data: m } = await supabase.from("store_members").select("user_id, role").eq("id", id).maybeSingle();
  if (!m) throw new Error("Anggota tidak ditemukan");
  if (me.role !== "pemilik" && m.role === "admin") {
    throw new Error("Hanya pemilik yang dapat mereset kata sandi admin");
  }

  const { error } = await adminClient().auth.admin.updateUserById(m.user_id, { password });
  if (error) throw new Error(error.message);
  await logActivity("reset_password_staf");
  revalidatePath("/pengaturan/pengguna");
}

// Kasir mengajukan pembatalan; pemilik/admin harus menyetujui
export async function requestCancel(formData: FormData) {
  const me = await getCurrentRole();
  if (!me || me.role === "pelanggan") throw new Error("Akun ini tidak memiliki akses toko");
  const supabase = createClient();
  const id = String(formData.get("id"));
  const alasan = String(formData.get("alasan") ?? "").trim();
  if (!alasan) throw new Error("Isi alasan pembatalan");
  const { error } = await supabase.rpc("request_cancel", { p_sale: id, p_alasan: alasan });
  if (error) throw new Error(error.message);
  await logActivity("batal_diajukan", { struk: id.slice(0, 8).toUpperCase(), alasan });
  revalidatePath("/riwayat");
  revalidatePath("/laporan");
}

// Pemilik/admin membatalkan langsung (diajukan lalu disetujui)
export async function cancelSale(formData: FormData) {
  const me = await getCurrentRole();
  if (!me || me.role === "kasir" || me.role === "pelanggan") throw new Error("Tidak punya akses");
  const supabase = createClient();
  const id = String(formData.get("id"));
  const alasan = String(formData.get("alasan") ?? "").trim();
  if (!alasan) throw new Error("Isi alasan pembatalan");
  const { error } = await supabase.rpc("request_cancel", { p_sale: id, p_alasan: alasan });
  if (error) throw new Error(error.message);
  const { error: e2 } = await supabase.rpc("resolve_cancel", { p_sale: id, p_setuju: true });
  if (e2) throw new Error(e2.message);
  await logActivity("batal_disetujui", { struk: id.slice(0, 8).toUpperCase(), alasan, langsung: true });
  revalidatePath("/riwayat");
  revalidatePath("/laporan");
  revalidatePath("/produk");
}

export async function resolveCancel(formData: FormData) {
  const me = await getCurrentRole();
  if (!me || me.role === "kasir" || me.role === "pelanggan") throw new Error("Tidak punya akses");
  const supabase = createClient();
  const id = String(formData.get("id"));
  const setuju = formData.get("setuju") === "1";
  const { error } = await supabase.rpc("resolve_cancel", { p_sale: id, p_setuju: setuju });
  if (error) throw new Error(error.message);
  await logActivity(setuju ? "batal_disetujui" : "batal_ditolak", { struk: id.slice(0, 8).toUpperCase() });
  revalidatePath("/riwayat");
  revalidatePath("/laporan");
  revalidatePath("/produk");
}



export async function requestSaleReturn(formData: FormData) {
  const me = await getCurrentRole();
  if (!me || me.role === "pelanggan") throw new Error("Akun ini tidak memiliki akses toko");

  const saleId = String(formData.get("sale_id") ?? "");
  const reason = String(formData.get("reason") ?? "").trim();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(saleId)) {
    throw new Error("Nomor transaksi tidak valid");
  }
  if (!reason || reason.length > 250) throw new Error("Alasan retur wajib diisi (maksimal 250 karakter)");

  const items: Array<{ sale_item_id: string; quantity: number; condition: string; serial_ids: string[] }> = [];
  for (const [key, value] of formData.entries()) {
    if (!key.startsWith("qty_")) continue;
    const saleItemId = key.slice(4);
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(saleItemId)) {
      throw new Error("Identitas barang retur tidak valid");
    }
    const rawQty = String(value).trim();
    if (!rawQty || rawQty === "0") continue;
    const quantity = Number(rawQty);
    const condition = String(formData.get(`condition_${saleItemId}`) ?? "");
    if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 1000000
      || !["layak_jual", "rusak"].includes(condition)) {
      throw new Error("Jumlah atau kondisi barang retur tidak valid");
    }
    const serialIds = formData.getAll(`serials_${saleItemId}`).map((item) => String(item).trim());
    if (serialIds.some((id) => !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))) {
      throw new Error("Nomor seri retur tidak valid");
    }
    items.push({ sale_item_id: saleItemId, quantity, condition, serial_ids: serialIds });
  }
  if (items.length === 0) throw new Error("Masukkan jumlah barang yang ingin diretur");

  const supabase = createClient();
  const { data, error } = await supabase.rpc("request_sale_return_with_serials", {
    p_sale_id: saleId,
    p_items: items,
    p_reason: reason,
  });
  if (error) throw new Error(error.message);
  try { await logActivity("retur_diajukan", { retur_id: String(data).slice(0, 8).toUpperCase(), struk: saleId.slice(0, 8).toUpperCase(), jumlah_jenis_barang: items.length }); } catch {}
  revalidatePath("/riwayat");
  revalidatePath("/produk");
  revalidatePath("/stok");
}

export async function resolveSaleReturn(formData: FormData) {
  const me = await getCurrentRole();
  if (!me || me.role === "kasir" || me.role === "pelanggan") throw new Error("Hanya pemilik atau admin yang dapat memproses retur");
  const returnId = String(formData.get("return_id") ?? "");
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(returnId)) {
    throw new Error("Nomor pengajuan retur tidak valid");
  }
  const approve = formData.get("approve") === "1";
  const refundConfirmed = formData.get("refund_confirmed") === "1";
  const supabase = createClient();
  const { error } = await supabase.rpc("resolve_sale_return", {
    p_return_id: returnId,
    p_approve: approve,
    p_refund_confirmed: refundConfirmed,
  });
  if (error) throw new Error(error.message);
  try { await logActivity(approve ? "retur_disetujui" : "retur_ditolak", { retur_id: returnId.slice(0, 8).toUpperCase() }); } catch {}
  revalidatePath("/riwayat");
  revalidatePath("/produk");
  revalidatePath("/stok");
  revalidatePath("/laporan");
}


export async function stocktakeProduct(formData: FormData) {
  const me = await getCurrentRole();
  if (!me || me.role === "kasir" || me.role === "pelanggan") {
    throw new Error("Hanya pemilik atau admin yang dapat melakukan stok opname");
  }
  const productId = String(formData.get("product_id") ?? "");
  const rawCount = String(formData.get("counted_stock") ?? "").trim();
  const counted = Number(rawCount);
  const note = String(formData.get("note") ?? "").trim() || "Stok opname";
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(productId)) {
    throw new Error("Produk tidak valid");
  }
  if (!rawCount || !Number.isSafeInteger(counted) || counted < 0 || counted > 1000000000) {
    throw new Error("Stok fisik harus bilangan bulat 0 sampai 1.000.000.000");
  }
  if (note.length > 250) throw new Error("Catatan maksimal 250 karakter");

  const supabase = createClient();
  const { data, error } = await supabase.rpc("stocktake_product", {
    p_store_id: me.storeId,
    p_product_id: productId,
    p_counted: counted,
    p_note: note,
  });
  if (error) throw new Error(error.message);
  const result = data as { stock_before?: number; stock_after?: number; difference?: number; changed?: boolean };
  try {
    await logActivity("stok_opname", {
      produk_id: productId,
      stok_sistem: Number(result.stock_before ?? 0),
      stok_fisik: Number(result.stock_after ?? counted),
      selisih: Number(result.difference ?? 0),
      catatan: note,
    });
  } catch {}
  revalidatePath("/stok");
  revalidatePath("/stok/opname");
  revalidatePath("/produk");
  revalidatePath("/kasir");
}


export async function createCategory(formData: FormData) {
  const me = await getCurrentRole();
  if (!me || me.role === "kasir" || me.role === "pelanggan") throw new Error("Tidak punya akses");
  const name = String(formData.get("name") ?? "").trim();
  if (!name || name.length > 80) throw new Error("Nama kategori wajib diisi (maksimal 80 karakter)");
  const supabase = createClient();
  const { error } = await supabase.from("product_categories").insert({ store_id: me.storeId, name });
  if (error?.code === "23505") throw new Error("Kategori dengan nama tersebut sudah ada.");
  if (error) throw new Error(error.message);
  try { await logActivity("tambah_kategori", { kategori: name }); } catch {}
  revalidatePath("/produk");
  revalidatePath("/kasir");
}

export async function updateCategory(formData: FormData) {
  const me = await getCurrentRole();
  if (!me || me.role === "kasir" || me.role === "pelanggan") throw new Error("Tidak punya akses");
  const id = String(formData.get("id") ?? "");
  const name = String(formData.get("name") ?? "").trim();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) throw new Error("Kategori tidak valid");
  if (!name || name.length > 80) throw new Error("Nama kategori wajib diisi (maksimal 80 karakter)");
  const supabase = createClient();
  const { error } = await supabase.from("product_categories").update({ name }).eq("id", id).eq("store_id", me.storeId);
  if (error?.code === "23505") throw new Error("Kategori dengan nama tersebut sudah ada.");
  if (error) throw new Error(error.message);
  try { await logActivity("ubah_kategori", { kategori: name }); } catch {}
  revalidatePath("/produk");
  revalidatePath("/kasir");
}

export async function deleteCategory(formData: FormData) {
  const me = await getCurrentRole();
  if (!me || me.role === "kasir" || me.role === "pelanggan") throw new Error("Tidak punya akses");
  const id = String(formData.get("id") ?? "");
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) throw new Error("Kategori tidak valid");
  const supabase = createClient();
  const { data: old } = await supabase.from("product_categories").select("name").eq("id", id).eq("store_id", me.storeId).maybeSingle();
  const { error } = await supabase.from("product_categories").delete().eq("id", id).eq("store_id", me.storeId);
  if (error) throw new Error(error.message);
  try { await logActivity("hapus_kategori", { kategori: old?.name ?? id }); } catch {}
  revalidatePath("/produk");
  revalidatePath("/kasir");
}



type CsvImportResult = {
  error?: string;
  inserted?: number;
  rejected?: number;
  rows?: Array<{ row: number; message: string }>;
};

function parseProductCsv(input: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < input.length; i++) {
    const char = input[i];
    if (quoted) {
      if (char === '"' && input[i + 1] === '"') { field += '"'; i++; }
      else if (char === '"') quoted = false;
      else field += char;
    } else if (char === '"' && field.length === 0) quoted = true;
    else if (char === ",") { row.push(field); field = ""; }
    else if (char === "\n" || char === "\r") {
      if (char === "\r" && input[i + 1] === "\n") i++;
      row.push(field);
      if (row.some((value) => value.trim() !== "")) rows.push(row);
      row = [];
      field = "";
    } else field += char;
  }
  if (quoted) throw new Error("CSV memiliki tanda kutip yang tidak berpasangan.");
  row.push(field);
  if (row.some((value) => value.trim() !== "")) rows.push(row);
  return rows;
}

export type ProductImportPreviewResult = {
  error?: string;
  headers?: string[];
  sampleRows?: string[][];
  totalRows?: number;
};

export async function previewProductsImport(formData: FormData): Promise<ProductImportPreviewResult> {
  const me = await getCurrentRole();
  if (!me || me.role === "kasir" || me.role === "pelanggan") return { error: "Hanya pemilik atau admin yang dapat mengimpor produk." };
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Pilih file CSV atau Excel terlebih dahulu." };
  if (file.size > 2 * 1024 * 1024) return { error: "Ukuran file maksimal 2 MB." };
  const extension = file.name.toLowerCase().split(".").pop();
  if (extension !== "csv" && extension !== "xlsx") return { error: "Format belum didukung. Gunakan file .csv atau .xlsx." };

  try {
    const matrix = extension === "xlsx"
      ? readXlsx(Buffer.from(await file.arrayBuffer()))
      : parseProductCsv((await file.text()).replace(/^\\uFEFF/, ""));
    if (matrix.length < 2) return { error: "File harus berisi header dan minimal satu baris produk." };
    if (matrix.length > 1001) return { error: "Maksimal 1.000 baris produk per impor." };
    const headers = matrix[0].map((value) => value.trim().toLowerCase());
    if (headers.some((value) => !value)) return { error: "Nama setiap kolom wajib diisi." };
    if (new Set(headers).size !== headers.length) return { error: "Nama kolom tidak boleh duplikat." };
    return {
      headers,
      sampleRows: matrix.slice(1, 5).map((row) => headers.map((_, index) => String(row[index] ?? ""))),
      totalRows: matrix.length - 1,
    };
  } catch (error) {
    return { error: error instanceof Error ? error.message : "File tidak dapat dibaca." };
  }
}

export async function importProductsFromCsv(formData: FormData): Promise<CsvImportResult> {
  const me = await getCurrentRole();
  if (!me || me.role === "kasir" || me.role === "pelanggan") return { error: "Hanya pemilik atau admin yang dapat mengimpor produk." };
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Pilih file CSV atau Excel terlebih dahulu." };
  if (file.size > 2 * 1024 * 1024) return { error: "Ukuran file maksimal 2 MB." };
  const extension = file.name.toLowerCase().split(".").pop();
  if (extension !== "csv" && extension !== "xlsx") return { error: "Format belum didukung. Gunakan file .csv atau .xlsx." };

  let matrix: string[][];
  try {
    if (extension === "xlsx") matrix = readXlsx(Buffer.from(await file.arrayBuffer()));
    else matrix = parseProductCsv((await file.text()).replace(/^\\uFEFF/, ""));
  } catch (error) {
    return { error: error instanceof Error ? error.message : "File tidak dapat dibaca." };
  }
  if (matrix.length < 2) return { error: "CSV harus berisi header dan minimal satu baris produk." };
  if (matrix.length > 1001) return { error: "Maksimal 1.000 baris produk per impor." };

  const headers = matrix[0].map((value) => value.trim().toLowerCase());
  if (headers.some((header) => !header)) return { error: "Nama setiap kolom wajib diisi." };
  if (new Set(headers).size !== headers.length) return { error: "Nama kolom tidak boleh duplikat." };
  const allowed = new Set(["sku", "name", "price", "cost", "stock", "min_stock", "category"]);
  const mapping: Record<string, string> = {};
  const rawMapping = String(formData.get("column_mapping") ?? "").trim();
  if (rawMapping) {
    try {
      const parsed = JSON.parse(rawMapping) as Record<string, unknown>;
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return { error: "Pemetaan kolom tidak valid." };
      for (const field of allowed) {
        const source = parsed[field];
        if (source === undefined || source === "") continue;
        if (typeof source !== "string" || !headers.includes(source)) return { error: `Pemetaan kolom ${field} tidak valid.` };
        mapping[field] = source;
      }
      const selectedSources = Object.values(mapping);
      if (new Set(selectedSources).size !== selectedSources.length) return { error: "Satu kolom sumber tidak boleh dipakai untuk beberapa field." };
      if (!mapping.name || !mapping.price) return { error: "Petakan kolom Nama dan Harga sebelum impor." };
    } catch {
      return { error: "Format pemetaan kolom tidak valid." };
    }
  } else {
    const missing = ["name", "price"].filter((header) => !headers.includes(header));
    if (missing.length) return { error: `Kolom wajib tidak ditemukan: ${missing.join(", ")}.` };
    const unknown = headers.filter((header) => !allowed.has(header));
    if (unknown.length) return { error: `Kolom tidak dikenal: ${unknown.join(", ")}.` };
  }
  const index = (name: string) => headers.indexOf(rawMapping ? (mapping[name] ?? "") : name);
  const cell = (cells: string[], name: string) => index(name) < 0 ? "" : String(cells[index(name)] ?? "").trim();

  const supabase = createClient();
  const branchId = await getActiveBranchId(me.storeId, me.userId);
  if (!branchId) return { error: "Cabang aktif tidak ditemukan. Pilih cabang terlebih dahulu." };
  const [{ data: categories, error: categoryError }, { data: existing, error: productError }] = await Promise.all([
    supabase.from("product_categories").select("id, name").eq("store_id", me.storeId).eq("branch_id", branchId),
    supabase.from("products").select("sku").eq("store_id", me.storeId),
  ]);
  if (categoryError || productError) return { error: "Gagal memeriksa kategori atau SKU yang sudah ada. Coba lagi." };
  const categoryMap = new Map((categories ?? []).map((category) => [category.name.trim().toLocaleLowerCase("id-ID"), category.id]));
  const usedSkus = new Set((existing ?? []).map((product) => String(product.sku ?? "").trim().toLocaleLowerCase("id-ID")).filter(Boolean));
  const batchSkus = new Set<string>();
  const valid: Array<{ row: number; payload: Record<string, unknown> }> = [];
  const rowErrors: Array<{ row: number; message: string }> = [];

  for (let i = 1; i < matrix.length; i++) {
    const cells = matrix[i], rowNumber = i + 1;
    const name = cell(cells, "name"), skuInput = cell(cells, "sku"), priceRaw = cell(cells, "price");
    const costRaw = cell(cells, "cost"), stockRaw = cell(cells, "stock"), minRaw = cell(cells, "min_stock");
    const categoryName = cell(cells, "category");
    const price = Number(priceRaw), cost = costRaw === "" ? 0 : Number(costRaw);
    const stock = stockRaw === "" ? 0 : Number(stockRaw), minStock = minRaw === "" ? 0 : Number(minRaw);
    let message = "";
    if (!name || name.length > 150) message = "Nama wajib diisi dan maksimal 150 karakter.";
    else if (!priceRaw || !Number.isFinite(price) || price < 0) message = "Harga jual harus angka nol atau lebih.";
    else if (!Number.isFinite(cost) || cost < 0) message = "Harga modal tidak valid.";
    else if (!Number.isSafeInteger(stock) || stock < 0) message = "Stok harus bilangan bulat nol atau lebih.";
    else if (!Number.isSafeInteger(minStock) || minStock < 0 || minStock > 1000000000) message = "Stok minimum harus bilangan bulat 0–1.000.000.000.";
    else if (skuInput.length > 64) message = "SKU maksimal 64 karakter.";
    const normalizedSku = skuInput.toLocaleLowerCase("id-ID");
    if (!message && normalizedSku && (usedSkus.has(normalizedSku) || batchSkus.has(normalizedSku))) message = "SKU sudah digunakan atau duplikat dalam file.";
    const categoryId = categoryName ? categoryMap.get(categoryName.toLocaleLowerCase("id-ID")) : null;
    if (!message && categoryName && !categoryId) message = `Kategori "${categoryName}" belum dibuat di toko.`;
    if (message) { rowErrors.push({ row: rowNumber, message }); continue; }
    const sku = skuInput || `AUTO-${crypto.randomUUID()}`;
    batchSkus.add(sku.toLocaleLowerCase("id-ID"));
    valid.push({ row: rowNumber, payload: { store_id: me.storeId, branch_id: branchId, sku, name, price, cost, stock, min_stock: minStock, category_id: categoryId ?? null } });
  }

  let inserted = 0;
  if (valid.length) {
    const { error } = await supabase.from("products").insert(valid.map((entry) => entry.payload));
    if (!error) inserted = valid.length;
    else {
      for (const entry of valid) {
        const { error: rowError } = await supabase.from("products").insert(entry.payload);
        if (rowError) rowErrors.push({ row: entry.row, message: rowError.code === "23505" ? "SKU sudah digunakan." : "Gagal menyimpan baris ini." });
        else inserted++;
      }
    }
  }
  try { await logActivity("impor_produk", { format: extension, jumlah: inserted, ditolak: rowErrors.length }); } catch {}
  revalidatePath("/produk"); revalidatePath("/kasir"); revalidatePath("/stok");
  return { inserted, rejected: rowErrors.length, rows: rowErrors.slice(0, 100) };
}


export async function createCustomer(formData: FormData) {
  const me = await getCurrentRole();
  if (!me || me.role === "kasir" || me.role === "pelanggan") throw new Error("Hanya pemilik atau admin yang dapat mengelola pelanggan.");
  const name = String(formData.get("name") ?? "").trim();
  const phone = String(formData.get("phone") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const memberCode = String(formData.get("member_code") ?? "").trim();
  const discount = Number(formData.get("discount_percent") ?? 0);
  if (!name || name.length > 120) throw new Error("Nama pelanggan wajib diisi (maksimal 120 karakter).");
  if (phone.length > 30) throw new Error("Nomor telepon maksimal 30 karakter.");
  if (email && (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254)) throw new Error("Email pelanggan tidak valid.");
  if (!memberCode || memberCode.length > 32) throw new Error("Kode member wajib diisi (maksimal 32 karakter).");
  if (!Number.isFinite(discount) || discount < 0 || discount > 100) throw new Error("Diskon member harus 0 sampai 100 persen.");
  const supabase = createClient();
  const { error } = await supabase.from("customers").insert({
    store_id: me.storeId, name, phone, email, member_code: memberCode, discount_percent: discount,
  });
  if (error?.code === "23505") throw new Error("Kode member sudah digunakan di toko ini.");
  if (error) throw new Error("Pelanggan belum dapat disimpan. Periksa data lalu coba lagi.");
  try { await logActivity("tambah_pelanggan", { nama: name, kode_member: memberCode }); } catch {}
  revalidatePath("/pengaturan/pelanggan");
  revalidatePath("/kasir");
}

export async function updateCustomer(formData: FormData) {
  const me = await getCurrentRole();
  if (!me || me.role === "kasir" || me.role === "pelanggan") throw new Error("Hanya pemilik atau admin yang dapat mengelola pelanggan.");
  const id = String(formData.get("id") ?? "");
  const name = String(formData.get("name") ?? "").trim();
  const phone = String(formData.get("phone") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const memberCode = String(formData.get("member_code") ?? "").trim();
  const discount = Number(formData.get("discount_percent") ?? 0);
  const active = formData.get("active") === "1";
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) throw new Error("Data pelanggan tidak valid.");
  if (!name || name.length > 120 || phone.length > 30 || !memberCode || memberCode.length > 32) throw new Error("Nama, nomor telepon, atau kode member tidak valid.");
  if (email && (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254)) throw new Error("Email pelanggan tidak valid.");
  if (!Number.isFinite(discount) || discount < 0 || discount > 100) throw new Error("Diskon member harus 0 sampai 100 persen.");
  const supabase = createClient();
  const { error } = await supabase.from("customers").update({
    name, phone, email, member_code: memberCode, discount_percent: discount, active,
    updated_at: new Date().toISOString(),
  }).eq("id", id).eq("store_id", me.storeId);
  if (error?.code === "23505") throw new Error("Kode member sudah digunakan di toko ini.");
  if (error) throw new Error("Perubahan pelanggan gagal disimpan.");
  try { await logActivity("ubah_pelanggan", { pelanggan_id: id, aktif: active }); } catch {}
  revalidatePath("/pengaturan/pelanggan");
  revalidatePath("/kasir");
}


export type ReceiptShareResult =
  | { error: string }
  | { shareId: string; url: string; expiresAt: string };

export async function createReceiptShare(saleId: string): Promise<ReceiptShareResult> {
  const me = await getCurrentRole();
  if (!me || me.role === "pelanggan") return { error: "Akun ini tidak dapat membagikan struk." };
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(saleId)) {
    return { error: "Nomor transaksi tidak valid." };
  }

  const supabase = createClient();
  const { data: sale, error: saleError } = await supabase
    .from("sales")
    .select("id, store_id, cashier_id, status")
    .eq("id", saleId)
    .eq("store_id", me.storeId)
    .maybeSingle();
  if (saleError || !sale || sale.status === "menunggu_pembayaran") {
    return { error: "Struk tidak ditemukan atau belum dibayar." };
  }
  if (me.role === "kasir" && sale.cashier_id !== me.userId) {
    return { error: "Kasir hanya dapat membagikan struk transaksi sendiri." };
  }

  const requestHeaders = headers();
  const host = (requestHeaders.get("x-forwarded-host") ?? requestHeaders.get("host") ?? "").split(",")[0].trim();
  const forwardedProtocol = (requestHeaders.get("x-forwarded-proto") ?? "").split(",")[0].trim();
  const originHeader = requestHeaders.get("origin");
  let protocol = forwardedProtocol || "https";
  if (!host) return { error: "Alamat aplikasi tidak dapat ditentukan." };
  if (originHeader) {
    try {
      const origin = new URL(originHeader);
      if (origin.host !== host) return { error: "Asal permintaan tidak valid." };
      if (!forwardedProtocol) protocol = origin.protocol.replace(":", "");
    } catch {
      return { error: "Asal permintaan tidak valid." };
    }
  }
  if (!["http", "https"].includes(protocol)) {
    return { error: "Alamat aplikasi tidak dapat ditentukan." };
  }

  const admin = adminClient();
  const now = new Date();
  const token = randomBytes(32).toString("base64url");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const expiresAt = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString();
  const { data: shareId, error: shareError } = await admin.rpc("create_receipt_share_atomic", {
    p_store_id: me.storeId,
    p_sale_id: saleId,
    p_created_by: me.userId,
    p_token_hash: tokenHash,
    p_expires_at: expiresAt,
  });
  if (shareError?.message?.includes("MAX_ACTIVE_RECEIPT_SHARES")) {
    return { error: "Maksimal 5 tautan aktif untuk satu struk. Cabut tautan lama terlebih dahulu." };
  }
  if (shareError || typeof shareId !== "string") {
    return { error: "Tautan struk gagal dibuat. Coba lagi." };
  }

  try { await logActivity("buat_tautan_struk", { struk: saleId.slice(0, 8).toUpperCase(), kedaluwarsa: expiresAt }); } catch {}
  revalidatePath("/riwayat");
  return {
    shareId,
    url: new URL(`/r/${token}`, `${protocol}://${host}`).toString(),
    expiresAt,
  };
}

export async function revokeReceiptShare(shareId: string): Promise<{ error?: string; success?: boolean }> {
  const me = await getCurrentRole();
  if (!me || me.role === "pelanggan") return { error: "Akun ini tidak dapat mencabut tautan struk." };
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(shareId)) {
    return { error: "Tautan struk tidak valid." };
  }

  const admin = adminClient();
  const { data: share, error: readError } = await admin
    .from("sale_receipt_shares")
    .select("id, sale_id, store_id, created_by, revoked_at")
    .eq("id", shareId)
    .eq("store_id", me.storeId)
    .maybeSingle();
  if (readError || !share) return { error: "Tautan struk tidak ditemukan." };
  if (me.role === "kasir" && share.created_by !== me.userId) {
    return { error: "Kasir hanya dapat mencabut tautan yang dibuat sendiri." };
  }
  if (share.revoked_at) return { success: true };

  const { error } = await admin
    .from("sale_receipt_shares")
    .update({ revoked_at: new Date().toISOString() })
    .eq("id", shareId)
    .eq("store_id", me.storeId)
    .is("revoked_at", null);
  if (error) return { error: "Tautan struk gagal dicabut. Coba lagi." };

  try { await logActivity("cabut_tautan_struk", { struk: share.sale_id.slice(0, 8).toUpperCase() }); } catch {}
  revalidatePath(`/riwayat/${share.sale_id}`);
  return { success: true };
}


export type ProductSearchItem = {
  id: string;
  sku: string;
  name: string;
  price: number;
  stock: number;
  min_stock: number;
  category_id: string | null;
};
export type ProductSearchResult = { error: string } | { products: ProductSearchItem[] };

export async function searchProducts(term: string): Promise<ProductSearchResult> {
  const me = await getCurrentRole();
  if (!me || me.role === "pelanggan") return { error: "Akun ini tidak memiliki akses kasir." };
  const normalized = String(term ?? "")
    .normalize("NFKC")
    .replace(/[^\p{L}\p{N}\s-]/gu, " ")
    .trim()
    .replace(/\s+/g, " ")
    .slice(0, 64);
  if (normalized.length < 2) return { products: [] };

  const supabase = createClient();
  const branchId = await getActiveBranchId(me.storeId, me.userId);
  if (!branchId) return { error: "Cabang aktif tidak ditemukan." };
  const { data, error } = await supabase
    .from("products")
    .select("id, sku, name, price, cost, stock, min_stock, category_id")
    .eq("store_id", me.storeId)
    .eq("branch_id", branchId)
    .eq("active", true)
    .or(`name.ilike.%${normalized}%,sku.ilike.%${normalized}%`)
    .order("name")
    .limit(100);
  if (error) return { error: "Pencarian produk gagal. Coba lagi." };
  return {
    products: (data ?? []).map((product) => ({
      id: product.id,
      sku: product.sku,
      name: product.name,
      price: Number(product.price),
      cost: Number(product.cost),
      stock: Number(product.stock),
      min_stock: Number(product.min_stock),
      category_id: product.category_id,
    })),
  };
}


const RENTAL_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function createRentalAsset(formData: FormData) {
  const me = await getCurrentRole();
  if (!me || !["pemilik", "admin"].includes(me.role)) throw new Error("Hanya pemilik atau admin yang dapat mengelola aset rental.");
  const name = String(formData.get("name") ?? "").trim();
  const code = String(formData.get("asset_code") ?? "").trim().toUpperCase();
  const category = String(formData.get("category") ?? "").trim();
  const billingUnit = String(formData.get("billing_unit") ?? "daily");
  const hourlyRate = Number(formData.get("hourly_rate") ?? 0);
  const dailyRate = Number(formData.get("daily_rate") ?? 0);
  const deposit = Number(formData.get("deposit_amount") ?? 0);
  if (!name || name.length > 120) throw new Error("Nama aset wajib diisi (maksimal 120 karakter).");
  if (!code || code.length > 40) throw new Error("Kode aset wajib diisi (maksimal 40 karakter).");
  if (!["hourly", "daily"].includes(billingUnit)) throw new Error("Satuan sewa tidak valid.");
  if (![hourlyRate, dailyRate, deposit].every((n) => Number.isFinite(n) && n >= 0 && n <= 100000000000)) throw new Error("Tarif dan deposit harus berupa angka yang valid.");
  const supabase = createClient();
  const { error } = await supabase.from("rental_assets").insert({
    store_id: me.storeId, asset_code: code, name, category, billing_unit: billingUnit,
    hourly_rate: hourlyRate, daily_rate: dailyRate, deposit_amount: deposit,
  });
  if (error?.code === "23505") throw new Error("Kode aset sudah digunakan.");
  if (error) throw new Error(error.message);
  await logActivity("tambah_aset_rental", { kode: code, nama: name });
  revalidatePath("/rental");
  revalidatePath("/rental/booking");
}

export async function createRentalBooking(formData: FormData) {
  const me = await getCurrentRole();
  if (!me || !["pemilik", "admin"].includes(me.role)) throw new Error("Hanya pemilik atau admin yang dapat membuat booking.");
  const assetId = String(formData.get("asset_id") ?? "");
  const customerName = String(formData.get("customer_name") ?? "").trim();
  const phone = String(formData.get("customer_phone") ?? "").trim();
  const email = String(formData.get("customer_email") ?? "").trim();
  const startRaw = String(formData.get("starts_at") ?? "");
  const endRaw = String(formData.get("ends_at") ?? "");
  const notes = String(formData.get("notes") ?? "").trim();
  if (!RENTAL_ID.test(assetId)) throw new Error("Aset rental tidak valid.");
  if (!customerName || customerName.length > 120) throw new Error("Nama pelanggan wajib diisi (maksimal 120 karakter).");
  if (phone.length > 32 || email.length > 160 || notes.length > 1000) throw new Error("Data pelanggan atau catatan terlalu panjang.");
  if (email && !/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email)) throw new Error("Format email pelanggan tidak valid.");
  const startsAt = parseJakartaDateTime(startRaw);
  const endsAt = parseJakartaDateTime(endRaw);
  if (!Number.isFinite(startsAt.getTime()) || !Number.isFinite(endsAt.getTime()) || endsAt <= startsAt) throw new Error("Waktu selesai harus setelah waktu mulai.");
  if (startsAt.getTime() < Date.now() - 5 * 60 * 1000) throw new Error("Waktu mulai booking tidak boleh di masa lalu.");
  const supabase = createClient();
  const { error } = await supabase.from("rental_bookings").insert({
    store_id: me.storeId, asset_id: assetId, booking_code: "", customer_name: customerName,
    customer_phone: phone, customer_email: email, starts_at: startsAt.toISOString(),
    ends_at: endsAt.toISOString(), status: "pending", billing_unit: "daily", notes,
  });
  if (error?.code === "23P01") throw new Error("Aset sudah dipesan pada rentang waktu tersebut. Pilih jadwal lain.");
  if (error) throw new Error(error.message);
  await logActivity("buat_booking_rental", { aset_id: assetId, pelanggan: customerName });
  revalidatePath("/rental/booking");
  revalidatePath("/rental");
}

export async function updateRentalBookingStatus(formData: FormData) {
  const me = await getCurrentRole();
  if (!me || !["pemilik", "admin"].includes(me.role)) throw new Error("Hanya pemilik atau admin yang dapat mengubah status booking.");
  const id = String(formData.get("id") ?? "");
  const nextStatus = String(formData.get("status") ?? "");
  if (!RENTAL_ID.test(id)) throw new Error("Booking tidak valid.");
  const supabase = createClient();
  const { data: booking, error: readError } = await supabase.from("rental_bookings").select("status,booking_code").eq("id", id).eq("store_id", me.storeId).maybeSingle();
  if (readError || !booking) throw new Error("Booking tidak ditemukan.");
  const allowed: Record<string, string[]> = {
    pending: ["confirmed", "cancelled"],
    confirmed: ["ongoing", "cancelled"],
    ongoing: ["completed"],
    completed: [],
    cancelled: [],
  };
  if (!allowed[booking.status]?.includes(nextStatus)) throw new Error("Perubahan status booking tidak diizinkan.");
  const { data: updated, error } = await supabase.from("rental_bookings").update({ status: nextStatus }).eq("id", id).eq("store_id", me.storeId).eq("status", booking.status).select("id").maybeSingle();
  if (error) throw new Error(error.message);
  if (!updated) throw new Error("Status booking berubah oleh proses lain. Muat ulang sebelum mencoba lagi.");
  await logActivity("ubah_status_booking_rental", { booking: booking.booking_code, status: nextStatus });
  revalidatePath("/rental/booking");
  revalidatePath("/rental");
}

export async function recordRentalPayment(formData: FormData) {
  const me = await getCurrentRole();
  if (!me || !["pemilik", "admin"].includes(me.role)) throw new Error("Hanya pemilik atau admin yang dapat mencatat pembayaran.");
  const bookingId = String(formData.get("booking_id") ?? "");
  const amount = Number(formData.get("amount") ?? 0);
  const method = String(formData.get("method") ?? "cash");
  const reference = String(formData.get("reference") ?? "").trim();
  if (!RENTAL_ID.test(bookingId)) throw new Error("Booking tidak valid.");
  if (!Number.isFinite(amount) || amount <= 0 || amount > 100000000000) throw new Error("Nominal pembayaran tidak valid.");
  if (!["cash", "transfer", "qris", "card", "other"].includes(method)) throw new Error("Metode pembayaran tidak valid.");
  if (reference.length > 120) throw new Error("Referensi pembayaran maksimal 120 karakter.");
  const supabase = createClient();
  const { data: booking, error: readError } = await supabase.from("rental_bookings").select("id,status").eq("id", bookingId).eq("store_id", me.storeId).maybeSingle();
  if (readError || !booking) throw new Error("Booking tidak ditemukan pada usaha ini.");
  if (booking.status === "cancelled") throw new Error("Booking yang dibatalkan tidak menerima pembayaran baru.");
  const { error } = await supabase.from("rental_payments").insert({
    store_id: me.storeId, booking_id: bookingId, amount, method, reference, status: "confirmed", recorded_by: me.userId,
  });
  if (error?.code === "23514") throw new Error("Nominal melebihi sisa tagihan dan deposit.");
  if (error) throw new Error(error.message);
  await logActivity("catat_pembayaran_rental", { booking_id: bookingId, amount, method });
  revalidatePath("/rental/booking");
}


export async function recordRentalRefund(formData: FormData) {
  const me = await getCurrentRole();
  if (!me || !["pemilik", "admin"].includes(me.role)) throw new Error("Hanya pemilik atau admin yang dapat mencatat pengembalian dana.");
  const paymentId = String(formData.get("payment_id") ?? "");
  const amount = Number(formData.get("amount") ?? 0);
  const method = String(formData.get("method") ?? "cash");
  const reference = String(formData.get("reference") ?? "").trim();
  const reason = String(formData.get("reason") ?? "").trim();
  if (!RENTAL_ID.test(paymentId)) throw new Error("Pembayaran asal tidak valid.");
  if (!Number.isFinite(amount) || amount <= 0 || amount > 100000000000) throw new Error("Nominal pengembalian dana tidak valid.");
  if (!["cash", "transfer", "other"].includes(method)) throw new Error("Metode pengembalian dana tidak valid.");
  if (reference.length > 120 || reason.length > 250) throw new Error("Referensi atau alasan terlalu panjang.");
  const supabase = createClient();
  const { data: payment, error: readError } = await supabase.from("rental_payments").select("id,status").eq("id", paymentId).eq("store_id", me.storeId).maybeSingle();
  if (readError || !payment) throw new Error("Pembayaran tidak ditemukan pada usaha ini.");
  if (payment.status !== "confirmed") throw new Error("Hanya pembayaran terkonfirmasi yang dapat dikembalikan.");
  const { error } = await supabase.from("rental_refunds").insert({
    store_id: me.storeId, payment_id: paymentId, amount, method, reference, reason, recorded_by: me.userId,
  });
  if (error?.code === "23514") throw new Error("Nominal melebihi sisa dana yang dapat dikembalikan.");
  if (error) throw new Error(error.message);
  await logActivity("pengembalian_dana_rental", { payment_id: paymentId, amount, method });
  revalidatePath("/rental/booking");
}


export async function createRentalMaintenance(formData: FormData) {
  const me = await getCurrentRole();
  if (!me || !["pemilik", "admin"].includes(me.role)) throw new Error("Hanya pemilik atau admin yang dapat mencatat perawatan.");
  const assetId = String(formData.get("asset_id") ?? "");
  const title = String(formData.get("title") ?? "").trim();
  const description = String(formData.get("description") ?? "").trim();
  const cost = Number(formData.get("cost") ?? 0);
  if (!RENTAL_ID.test(assetId)) throw new Error("Aset rental tidak valid.");
  if (!title || title.length > 120 || description.length > 1000) throw new Error("Judul atau catatan perawatan tidak valid.");
  if (!Number.isFinite(cost) || cost < 0 || cost > 100000000000) throw new Error("Biaya perawatan tidak valid.");
  const supabase = createClient();
  const { data: asset, error: assetError } = await supabase.from("rental_assets").select("id").eq("id", assetId).eq("store_id", me.storeId).maybeSingle();
  if (assetError || !asset) throw new Error("Aset tidak ditemukan pada usaha ini.");
  const { error } = await supabase.from("rental_maintenance").insert({
    store_id: me.storeId, asset_id: assetId, title, description, cost, created_by: me.userId,
  });
  if (error) throw new Error(error.message);
  await logActivity("catat_perawatan_rental", { aset_id: assetId, judul: title, biaya: cost });
  revalidatePath("/rental");
}

export async function updateRentalMaintenanceStatus(formData: FormData) {
  const me = await getCurrentRole();
  if (!me || !["pemilik", "admin"].includes(me.role)) throw new Error("Hanya pemilik atau admin yang dapat mengubah status perawatan.");
  const id = String(formData.get("id") ?? "");
  const status = String(formData.get("status") ?? "");
  if (!RENTAL_ID.test(id) || !["scheduled", "in_progress", "completed", "cancelled"].includes(status)) throw new Error("Data status perawatan tidak valid.");
  const supabase = createClient();
  const { data: maintenance, error: readError } = await supabase.from("rental_maintenance").select("id,status,asset_id").eq("id", id).eq("store_id", me.storeId).maybeSingle();
  if (readError || !maintenance) throw new Error("Catatan perawatan tidak ditemukan.");
  const allowed: Record<string, string[]> = {
    scheduled: ["in_progress", "cancelled"],
    in_progress: ["completed", "cancelled"],
    completed: [],
    cancelled: [],
  };
  if (!allowed[maintenance.status]?.includes(status)) throw new Error("Perubahan status perawatan tidak diizinkan.");
  const { data: updated, error } = await supabase.from("rental_maintenance").update({ status, completed_at: status === "completed" ? new Date().toISOString() : null }).eq("id", id).eq("store_id", me.storeId).eq("status", maintenance.status).select("id").maybeSingle();
  if (error) throw new Error(error.message);
  if (!updated) throw new Error("Status perawatan berubah oleh proses lain. Muat ulang sebelum mencoba lagi.");
  await logActivity("ubah_status_perawatan_rental", { perawatan_id: id, status });
  revalidatePath("/rental");
}

export async function updateRentalAsset(formData: FormData) {
  const me = await getCurrentRole();
  if (!me || !["pemilik", "admin"].includes(me.role)) throw new Error("Hanya pemilik atau admin yang dapat mengelola aset rental.");
  const id = String(formData.get("id") ?? "");
  const name = String(formData.get("name") ?? "").trim();
  const code = String(formData.get("asset_code") ?? "").trim().toUpperCase();
  const category = String(formData.get("category") ?? "").trim();
  const billingUnit = String(formData.get("billing_unit") ?? "daily");
  const hourlyRate = Number(formData.get("hourly_rate") ?? 0);
  const dailyRate = Number(formData.get("daily_rate") ?? 0);
  const deposit = Number(formData.get("deposit_amount") ?? 0);
  if (!RENTAL_ID.test(id)) throw new Error("Aset rental tidak valid.");
  if (!name || name.length > 120 || !code || code.length > 40 || category.length > 80) throw new Error("Nama, kode, atau kategori aset tidak valid.");
  if (!["hourly", "daily"].includes(billingUnit)) throw new Error("Satuan sewa tidak valid.");
  if (![hourlyRate, dailyRate, deposit].every((n) => Number.isFinite(n) && n >= 0 && n <= 100000000000)) throw new Error("Tarif dan deposit harus berupa angka yang valid.");
  const supabase = createClient();
  const { error } = await supabase.from("rental_assets").update({
    name, asset_code: code, category, billing_unit: billingUnit,
    hourly_rate: hourlyRate, daily_rate: dailyRate, deposit_amount: deposit,
  }).eq("id", id).eq("store_id", me.storeId);
  if (error?.code === "23505") throw new Error("Kode aset sudah digunakan oleh unit lain.");
  if (error) throw new Error(error.message);
  await logActivity("ubah_detail_aset_rental", { aset_id: id, kode: code, nama: name });
  revalidatePath("/rental");
  revalidatePath("/rental/booking");
}

export async function updateRentalAssetStatus(formData: FormData) {
  const me = await getCurrentRole();
  if (!me || !["pemilik", "admin"].includes(me.role)) throw new Error("Hanya pemilik atau admin yang dapat mengubah status aset.");
  const id = String(formData.get("id") ?? "");
  const status = String(formData.get("status") ?? "");
  if (!RENTAL_ID.test(id) || !["available", "maintenance", "inactive"].includes(status)) throw new Error("Data status aset tidak valid.");
  const supabase = createClient();
  const { error } = await supabase.from("rental_assets").update({ status }).eq("id", id);
  if (error?.code === "23514") throw new Error(error.message);
  if (error) throw new Error(error.message);
  await logActivity("ubah_status_aset_rental", { aset_id: id, status });
  revalidatePath("/rental");
  revalidatePath("/rental/booking");
}


export async function createProductSerial(formData: FormData) {
  const me = await getCurrentRole();
  if (!me || me.role === "kasir" || me.role === "pelanggan") throw new Error("Tidak punya akses");
  const productId = String(formData.get("product_id") ?? "").trim();
  const serialNumber = String(formData.get("serial_number") ?? "").trim();
  const warrantyStart = String(formData.get("warranty_starts_at") ?? "").trim() || null;
  const warrantyEnd = String(formData.get("warranty_ends_at") ?? "").trim() || null;
  const note = String(formData.get("note") ?? "").trim();
  if (!/^[0-9a-f-]{36}$/i.test(productId)) throw new Error("Produk tidak valid");
  if (!serialNumber || serialNumber.length > 120) throw new Error("Nomor seri wajib diisi (maksimal 120 karakter)");
  if (note.length > 250) throw new Error("Catatan maksimal 250 karakter");
  const validDate = (value: string | null) => !value || (/^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)));
  if (!validDate(warrantyStart) || !validDate(warrantyEnd) || (warrantyStart && warrantyEnd && warrantyEnd < warrantyStart)) {
    throw new Error("Rentang tanggal garansi tidak valid");
  }
  const supabase = createClient();
  const branchId = await getActiveBranchId(me.storeId, me.userId);
  if (!branchId) throw new Error("Cabang aktif tidak ditemukan");
  const { data: product, error: productError } = await supabase.from("products")
    .select("id,branch_id,stock,track_serials").eq("id", productId).eq("store_id", me.storeId).eq("branch_id", branchId).maybeSingle();
  if (productError) throw new Error(productError.message);
  if (!product || !product.track_serials) throw new Error("Aktifkan pelacakan serial pada produk terlebih dahulu");
  const { count, error: countError } = await supabase.from("product_serials")
    .select("id", { count: "exact", head: true }).eq("store_id", me.storeId).eq("branch_id", branchId)
    .eq("product_id", productId).in("status", ["in_stock", "returned", "reserved"]);
  if (countError) throw new Error(countError.message);
  if ((count ?? 0) >= product.stock) throw new Error("Jumlah serial aktif sudah sama dengan stok. Tambah stok terlebih dahulu untuk mendaftarkan unit baru.");
  const { error } = await supabase.from("product_serials").insert({
    store_id: me.storeId, branch_id: branchId, product_id: productId, serial_number: serialNumber,
    warranty_starts_at: warrantyStart, warranty_ends_at: warrantyEnd, note,
  });
  if (error?.code === "23505") throw new Error("Nomor seri sudah terdaftar di toko ini.");
  if (error) throw new Error(error.message);
  await logActivity("tambah_serial_produk", { product_id: productId, serial_number: serialNumber });
  revalidatePath("/produk");
}

export async function resolveProductSerialWarranty(formData: FormData) {
  const me = await getCurrentRole();
  if (!me || me.role === "kasir" || me.role === "pelanggan") throw new Error("Tidak punya akses");
  const serialId = String(formData.get("serial_id") ?? "");
  const outcome = String(formData.get("outcome") ?? "");
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(serialId)
    || !["returned", "lost"].includes(outcome)) throw new Error("Resolusi garansi tidak valid");
  const supabase = createClient();
  const { error } = await supabase.rpc("resolve_product_serial_warranty", {
    p_serial_id: serialId,
    p_outcome: outcome,
  });
  if (error) throw new Error(error.message);
  await logActivity("resolusi_garansi_serial", { serial_id: serialId, status: outcome });
  revalidatePath("/produk");
}

export async function markNotificationRead(formData: FormData) {
  const me = await getCurrentRole();
  if (!me || me.role === "kasir" || me.role === "pelanggan") throw new Error("Tidak punya akses");
  const id = String(formData.get("notification_id") ?? "");
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) throw new Error("Notifikasi tidak valid");
  const supabase = createClient();
  const { data, error } = await supabase.from("notifications").update({ read_at: new Date().toISOString() })
    .eq("id", id).eq("recipient_id", me.userId).is("read_at", null).select("id").maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error("Notifikasi sudah dibaca atau tidak tersedia");
  revalidatePath("/notifikasi");
  revalidatePath("/", "layout");
}

export async function markAllNotificationsRead() {
  const me = await getCurrentRole();
  if (!me || me.role === "kasir" || me.role === "pelanggan") throw new Error("Tidak punya akses");
  const supabase = createClient();
  const { error } = await supabase.from("notifications").update({ read_at: new Date().toISOString() })
    .eq("recipient_id", me.userId).is("read_at", null);
  if (error) throw new Error(error.message);
  revalidatePath("/notifikasi");
  revalidatePath("/", "layout");
}

export async function switchActiveBranch(formData: FormData) {
  const me = await getCurrentRole();
  if (!me || me.role === "pelanggan") throw new Error("Tidak punya akses");
  const branchId = String(formData.get("branch_id") ?? "");
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(branchId)) throw new Error("Cabang tidak valid");
  const supabase = createClient();
  const { error } = await supabase.rpc("set_active_branch", { p_branch_id: branchId });
  if (error) throw new Error(error.message);
  revalidatePath("/", "layout");
}

export async function createBranch(formData: FormData) {
  const me = await getCurrentRole();
  if (!me || me.role === "pelanggan" || me.scope !== "store" || !["pemilik", "admin"].includes(me.role)) throw new Error("Hanya pemilik atau admin toko yang dapat menambah cabang");
  const code = String(formData.get("code") ?? "").trim().toUpperCase();
  const name = String(formData.get("name") ?? "").trim();
  const address = String(formData.get("address") ?? "").trim();
  if (!/^[A-Z0-9_-]{2,20}$/.test(code) || !name || name.length > 100 || address.length > 250) throw new Error("Data cabang tidak valid");
  const supabase = createClient();
  const { data: branchId, error } = await supabase.rpc("create_store_branch", { p_code: code, p_name: name, p_address: address });
  if (error) throw new Error(error.message);
  const { error: selectError } = await supabase.rpc("set_active_branch", { p_branch_id: branchId });
  if (selectError) throw new Error(selectError.message);
  await logActivity("tambah_cabang", { kode: code, nama: name });
  revalidatePath("/", "layout");
  revalidatePath("/pengaturan/cabang");
}

export async function assignBranchMember(formData: FormData) {
  const me = await getCurrentRole();
  if (!me || me.role === "kasir" || me.role === "pelanggan") throw new Error("Tidak punya akses");
  const branchId = String(formData.get("branch_id") ?? "");
  const userId = String(formData.get("user_id") ?? "");
  const role = String(formData.get("role") ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(branchId) || !/^[0-9a-f-]{36}$/i.test(userId) || !["admin", "kasir"].includes(role)) throw new Error("Penugasan cabang tidak valid");
  const supabase = createClient();
  const { data: member, error: memberError } = await supabase.from("store_members").select("user_id").eq("store_id", me.storeId).eq("user_id", userId).eq("active", true).maybeSingle();
  if (memberError || !member) throw new Error("Anggota aktif tidak ditemukan pada usaha ini");
  const { data: branch, error: branchError } = await supabase.from("store_branches").select("id,store_id").eq("id", branchId).eq("store_id", me.storeId).maybeSingle();
  if (branchError || !branch) throw new Error("Cabang tidak ditemukan");
  const { error } = await supabase.from("branch_members").upsert({ branch_id: branchId, store_id: me.storeId, user_id: userId, role, active: true }, { onConflict: "branch_id,user_id" });
  if (error) throw new Error(error.message);
  await logActivity("penugasan_anggota_cabang", { user_id: userId, branch_id: branchId, role });
  revalidatePath("/pengaturan/cabang");
}

export async function syncOfflineCashSale(input: {
 idempotencyKey:string;storeId:string;userId:string;branchId:string;shiftId:string;items:CheckoutItem[];paid:number;customerId:string|null;clientCreatedAt:string;
 snapshot:{items:{product_id:string;qty:number;sku:string;name:string;price:number;cost:number}[];subtotal:number;discount_amount:number;tax_rate:number;tax_amount:number;rounding_adjustment:number;total:number;discount_percent:number;tax_enabled:boolean;rounding_increment:number;rounding_mode:"nearest"|"up"|"down"};
}):Promise<{error:string}|{status:string;reason?:string;saleId?:string}> {
 const me=await getCurrentRole();
 if(!me||me.role==="pelanggan"||me.storeId!==input.storeId||me.userId!==input.userId)return {error:"Identitas sesi tidak cocok dengan transaksi offline."};
 const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
 if(![input.idempotencyKey,input.branchId,input.shiftId].every(v=>uuid.test(v))||!Array.isArray(input.items)||input.items.length<1||input.items.length>200||!Number.isFinite(input.paid)||input.paid<0||!input.snapshot||!Array.isArray(input.snapshot.items)||!Number.isFinite(Date.parse(input.clientCreatedAt)))return {error:"Snapshot transaksi offline tidak valid."};
 if(input.items.some(item=>!uuid.test(item.product_id)||!Number.isSafeInteger(item.qty)||item.qty<1||item.qty>999999))return {error:"Daftar barang offline tidak valid."};
 const supabase=createClient();
 const {data,error}=await supabase.rpc("sync_offline_cash_sale",{p_idempotency_key:input.idempotencyKey,p_branch_id:input.branchId,p_shift_id:input.shiftId,p_items:input.items,p_paid:input.paid,p_customer_id:input.customerId,p_snapshot:input.snapshot,p_client_created_at:input.clientCreatedAt});
 if(error)return {error:error.message};
 const result=data as {status?:string;reason?:string;sale_id?:string};
 if(!result?.status)return {error:"Server tidak mengembalikan status sinkronisasi."};
 if(result.status==="synced"){revalidatePath("/kasir");revalidatePath("/riwayat");revalidatePath("/laporan");}
 return {status:result.status,reason:result.reason,saleId:result.sale_id};
}

export async function resolveOfflineSaleConflict(formData: FormData) {
  const me = await getCurrentRole();
  if (!me || me.role === "kasir" || me.role === "pelanggan") throw new Error("Hanya pengelola yang dapat menyelesaikan konflik transaksi offline.");
  const id = String(formData.get("offline_sale_id") ?? "");
  const action = String(formData.get("resolution_action") ?? "");
  const note = String(formData.get("note") ?? "").trim();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id) || !["retry", "reject"].includes(action) || note.length > 500) throw new Error("Resolusi transaksi tidak valid.");
  const supabase = createClient();
  const newShiftId = String(formData.get("new_shift_id") ?? "");
  if (newShiftId) {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(newShiftId) || action !== "retry") throw new Error("Shift pengganti tidak valid.");
    const { error: shiftError } = await supabase.rpc("reassign_offline_sale_shift", { p_offline_sale_id: id, p_new_shift_id: newShiftId });
    if (shiftError) throw new Error(shiftError.message);
  }
  const { error } = await supabase.rpc("resolve_offline_sale_conflict", { p_offline_sale_id: id, p_action: action, p_note: note });
  if (error) throw new Error(error.message);
  await logActivity("resolusi_transaksi_offline", { offline_sale_id: id, action, note });
  revalidatePath("/pengaturan/offline");
  revalidatePath("/kasir");
}

export async function createInventoryTransfer(formData: FormData) {
  const me = await getCurrentRole();
  if (!me || me.role === "kasir" || me.role === "pelanggan") throw new Error("Hanya pengelola cabang yang dapat mentransfer stok.");
  const sourceProductId = String(formData.get("source_product_id") ?? "");
  const destinationProductId = String(formData.get("destination_product_id") ?? "");
  const quantity = Number(formData.get("quantity"));
  const note = String(formData.get("note") ?? "").trim();
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!uuid.test(sourceProductId) || !uuid.test(destinationProductId) || !Number.isSafeInteger(quantity) || quantity < 1 || quantity > 1000000 || note.length > 250) throw new Error("Data transfer stok tidak valid.");
  const supabase = createClient();
  const { data, error } = await supabase.rpc("create_inventory_transfer", { p_source_product_id: sourceProductId, p_destination_product_id: destinationProductId, p_quantity: quantity, p_note: note });
  if (error) throw new Error(error.message);
  await logActivity("transfer_stok_cabang", { transfer_id: data, quantity });
  revalidatePath("/stok");
  revalidatePath("/stok/transfer");
  revalidatePath("/produk");
}
