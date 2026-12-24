"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { getCurrentRole } from "@/lib/auth-role";
import { logActivity } from "@/lib/log";

export type CheckoutItem = { product_id: string; qty: number };
export type AuthResult = { error?: string; info?: string };

const LOGO_MAX_BYTES = 150 * 1024;

// Hanya dipakai di server. SUPABASE_SERVICE_ROLE_KEY jangan pernah diekspos ke browser.
function adminClient() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error("SUPABASE_SERVICE_ROLE_KEY belum diisi di server");
  return createAdminClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, {
    auth: { persistSession: false },
  });
}

export async function login(formData: FormData): Promise<AuthResult> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !password) {
    return { error: "Masukkan email dan kata sandi yang valid" };
  }

  // Supabase Auth handles credential validation and its built-in rate limits.
  // Do not require the service-role secret for ordinary user sign-in.
  const supabase = createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
    return { error: "Email atau kata sandi salah. Jika belum punya akun, pilih Daftar." };
  }

  const me = await getCurrentRole();
  if (!me) {
    await supabase.auth.signOut();
    return { error: "Akun berhasil masuk, tetapi belum memiliki toko aktif. Hubungi pemilik toko." };
  }

  await logActivity("login");
  redirect("/kasir");
}

export async function signup(formData: FormData): Promise<AuthResult> {
  const supabase = createClient();
  const namaToko = String(formData.get("nama_toko") ?? "").trim() || "Toko Saya";
  const { data, error } = await supabase.auth.signUp({
    email: String(formData.get("email") ?? ""),
    password: String(formData.get("password") ?? ""),
    options: { data: { nama_toko: namaToko } },
  });
  if (error) return { error: error.message };
  if (!data.session) {
    return { info: "Akun dibuat. Cek email Anda untuk konfirmasi, lalu masuk." };
  }
  redirect("/kasir");
}

export async function logout() {
  const supabase = createClient();
  await supabase.auth.signOut();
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
  if (!name) throw new Error("Nama produk wajib diisi");
  if (!Number.isFinite(price) || price < 0 || !Number.isFinite(cost) || cost < 0) {
    throw new Error("Harga jual dan modal harus angka positif atau nol");
  }
  if (!Number.isSafeInteger(stock) || stock < 0) throw new Error("Stok awal harus bilangan bulat nol atau lebih");
  // SKU kosong dibuat unik agar produk tanpa barcode tidak bentrok dengan produk lain.
  const sku = skuInput || `AUTO-${crypto.randomUUID()}`;
  const { error } = await supabase.from("products").insert({
    store_id: store.id,
    sku,
    name,
    price,
    cost,
    stock,
  });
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
  const skuInput = String(formData.get("sku") ?? "").trim();
  const sku = skuInput || `AUTO-${crypto.randomUUID()}`;
  if (!name) throw new Error("Nama produk wajib diisi");
  if (!Number.isFinite(price) || price < 0) throw new Error("Harga jual tidak valid");

  const { data: old } = await supabase.from("products").select("name, price").eq("id", id).maybeSingle();
  const { error } = await supabase
    .from("products")
    .update({
      sku,
      name,
      price,
      cost: Number(formData.get("cost") ?? 0),
    })
    .eq("id", id);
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
  const supabase = createClient();
  const id = String(formData.get("id"));
  const { data: old } = await supabase.from("products").select("name").eq("id", id).maybeSingle();
  const { error } = await supabase.from("products").delete().eq("id", id);
  if (error) throw new Error(error.message);
  await logActivity("hapus_produk", { barang: old?.name ?? id });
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

export async function checkout(
  items: CheckoutItem[],
  paid: number,
  method: string
): Promise<{ error: string } | { id: string }> {
  const me = await getCurrentRole();
  if (!me || me.role === "pelanggan") return { error: "Akun ini tidak memiliki akses kasir." };
  if (!Array.isArray(items) || items.length === 0 || items.length > 200) return { error: "Keranjang kosong atau terlalu banyak item." };
  if (!Number.isFinite(paid) || paid < 0) return { error: "Nominal pembayaran tidak valid." };
  if (!["tunai", "transfer", "qris", "kartu"].includes(method)) return { error: "Metode pembayaran tidak valid." };
  if (items.some((item) => !item.product_id || !Number.isInteger(item.qty) || item.qty <= 0)) return { error: "Data barang di keranjang tidak valid." };

  const supabase = createClient();
  const { data, error } = await supabase.rpc("create_sale", {
    p_items: items,
    p_paid: paid,
    p_method: method,
    p_store_id: me.storeId,
  });
  if (error) return { error: error.message };
  await logActivity("penjualan", { struk: String(data).slice(0, 8).toUpperCase(), metode: method, bayar: paid });
  revalidatePath("/produk");
  revalidatePath("/laporan");
  return { id: data as string };
}

export async function updateStore(formData: FormData) {
  const me = await getCurrentRole();
  if (!me || me.role === "kasir" || me.role === "pelanggan") throw new Error("Tidak punya akses");
  const supabase = createClient();
  const patch: Record<string, unknown> = {
    name: String(formData.get("name") ?? "").trim(),
    address: String(formData.get("address") ?? "").trim(),
  };
  if (formData.get("hapus_logo") === "1") patch.logo_url = null;

  const logo = formData.get("logo");
  if (logo instanceof File && logo.size > 0) {
    if (logo.size > LOGO_MAX_BYTES) throw new Error("Ukuran logo maksimal 150 KB");
    if (!["image/png", "image/jpeg"].includes(logo.type)) throw new Error("Logo harus PNG atau JPG");
    const b64 = Buffer.from(await logo.arrayBuffer()).toString("base64");
    patch.logo_url = `data:${logo.type};base64,${b64}`;
  }

  const { error } = await supabase.from("stores").update(patch).eq("id", String(formData.get("id")));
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

// DEMO: pergantian paket langsung aktif tanpa pembayaran.
// Saat pembayaran sudah tersambung, ganti isi fungsi ini dengan
// pembuatan transaksi di layanan pembayaran, lalu aktifkan paket
// setelah notifikasi pembayaran (webhook) diterima.
export async function changePlan(formData: FormData) {
  const me = await getCurrentRole();
  if (!me || me.role !== "pemilik") throw new Error("Hanya pemilik yang dapat mengubah paket");
  const plan = String(formData.get("plan") ?? "");
  if (!["gratis", "toko", "multi"].includes(plan)) throw new Error("Paket tidak valid");
  // Gunakan storeId dari sesi terverifikasi, bukan ID kosong atau nilai dari form.
  const supabase = createClient();
  const { error } = await supabase.from("stores").update({ plan }).eq("id", me.storeId);
  if (error) throw new Error(error.message);
  await logActivity("ganti_paket", { paket: plan });
  revalidatePath("/pengaturan");
}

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
  if (!me || me.role === "kasir" || me.role === "pelanggan") return { error: "Tidak punya akses" };

  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  const role = String(formData.get("role") ?? "kasir");
  const undang = formData.get("undang") === "1";
  if (!["kasir", "admin"].includes(role)) return { error: "Peran tidak valid" };
  if (role === "admin" && me.role !== "pemilik") return { error: "Hanya pemilik yang bisa menambah admin" };
  if (!undang && password.length < 8) return { error: "Isi kata sandi sementara (min. 8 karakter) atau pilih kirim undangan" };

  const admin = adminClient();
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

  const supabase = createClient();
  const { error: e2 } = await supabase.from("store_members").insert({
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
  if (!me || me.role === "kasir" || me.role === "pelanggan") throw new Error("Tidak punya akses");
  const supabase = createClient();
  const id = String(formData.get("id"));
  const role = String(formData.get("role"));
  const active = formData.get("active") === "1";
  if (!["kasir", "admin"].includes(role)) throw new Error("Peran tidak valid");

  const { data: cur } = await supabase.from("store_members").select("role").eq("id", id).maybeSingle();
  if (role === "admin" && cur?.role !== "admin" && me.role !== "pemilik") {
    throw new Error("Hanya pemilik yang bisa menjadikan admin");
  }

  const { error } = await supabase.from("store_members").update({ role, active }).eq("id", id);
  if (error) throw new Error(error.message);
  await logActivity("ubah_staf", { peran: role, aktif: active });
  revalidatePath("/pengaturan/pengguna");
}

export async function resetStaffPassword(formData: FormData) {
  const me = await getCurrentRole();
  if (!me || me.role === "kasir" || me.role === "pelanggan") throw new Error("Tidak punya akses");
  const supabase = createClient();
  const id = String(formData.get("id"));
  const password = String(formData.get("password") ?? "");
  if (password.length < 8) throw new Error("Kata sandi minimal 8 karakter");

  const { data: m } = await supabase.from("store_members").select("user_id").eq("id", id).maybeSingle();
  if (!m) throw new Error("Anggota tidak ditemukan");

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

