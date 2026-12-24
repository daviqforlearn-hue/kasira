"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export type CheckoutItem = { product_id: string; qty: number };

export type AuthResult = { error?: string; info?: string };

export async function login(formData: FormData): Promise<AuthResult> {
  const supabase = createClient();
  const { error } = await supabase.auth.signInWithPassword({
    email: String(formData.get("email") ?? ""),
    password: String(formData.get("password") ?? ""),
  });
  if (error) return { error: "Email atau kata sandi salah" };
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
  const supabase = createClient();
  const { data: store } = await supabase.from("stores").select("id").single();
  if (!store) throw new Error("Toko tidak ditemukan");

  const { error } = await supabase.from("products").insert({
    store_id: store.id,
    sku: String(formData.get("sku") ?? "").trim(),
    name: String(formData.get("name") ?? "").trim(),
    price: Number(formData.get("price") ?? 0),
    cost: Number(formData.get("cost") ?? 0),
    stock: Number(formData.get("stock") ?? 0),
  });
  if (error) throw new Error(error.message);
  revalidatePath("/produk");
  revalidatePath("/kasir");
}

export async function deleteProduct(formData: FormData) {
  const supabase = createClient();
  const { error } = await supabase
    .from("products")
    .delete()
    .eq("id", String(formData.get("id")));
  if (error) throw new Error(error.message);
  revalidatePath("/produk");
  revalidatePath("/kasir");
}

export async function restock(formData: FormData) {
  const supabase = createClient();
  const id = String(formData.get("id"));
  const add = Number(formData.get("qty") ?? 0);
  if (!add) return;

  const { data: product } = await supabase
    .from("products")
    .select("stock")
    .eq("id", id)
    .single();
  if (!product) throw new Error("Produk tidak ditemukan");

  const { error } = await supabase
    .from("products")
    .update({ stock: product.stock + add })
    .eq("id", id);
  if (error) throw new Error(error.message);
  revalidatePath("/produk");
  revalidatePath("/kasir");
}

export async function checkout(
  items: CheckoutItem[],
  paid: number,
  method: string
): Promise<{ error: string } | { id: string }> {
  const supabase = createClient();
  const { data, error } = await supabase.rpc("create_sale", {
    p_items: items,
    p_paid: paid,
    p_method: method,
  });
  if (error) return { error: error.message };
  revalidatePath("/produk");
  revalidatePath("/laporan");
  return { id: data as string };
}

export async function updateStore(formData: FormData) {
  const supabase = createClient();
  const { error } = await supabase
    .from("stores")
    .update({
      name: String(formData.get("name") ?? "").trim(),
      address: String(formData.get("address") ?? "").trim(),
    })
    .eq("id", String(formData.get("id")));
  if (error) throw new Error(error.message);
  revalidatePath("/pengaturan");
}

export async function changePassword(formData: FormData): Promise<AuthResult> {
  const password = String(formData.get("password") ?? "");
  if (password.length < 6) return { error: "Kata sandi minimal 6 karakter" };
  const supabase = createClient();
  const { error } = await supabase.auth.updateUser({ password });
  if (error) return { error: error.message };
  return { info: "Kata sandi berhasil diubah" };
}

export async function updateProduct(formData: FormData) {
  const supabase = createClient();
  const { error } = await supabase
    .from("products")
    .update({
      sku: String(formData.get("sku") ?? "").trim(),
      name: String(formData.get("name") ?? "").trim(),
      price: Number(formData.get("price") ?? 0),
      cost: Number(formData.get("cost") ?? 0),
    })
    .eq("id", String(formData.get("id")));
  if (error) throw new Error(error.message);
  revalidatePath("/produk");
  revalidatePath("/kasir");
}

// DEMO: pergantian paket langsung aktif tanpa pembayaran.
// Saat pembayaran sudah tersambung, ganti isi fungsi ini dengan
// pembuatan transaksi di layanan pembayaran, dan aktifkan paket
// setelah notifikasi pembayaran (webhook) diterima.
export async function changePlan(formData: FormData) {
  const plan = String(formData.get("plan") ?? "");
  if (!["gratis", "toko", "multi"].includes(plan)) throw new Error("Paket tidak valid");
  const supabase = createClient();
  const { error } = await supabase
    .from("stores")
    .update({ plan })
    .eq("id", String(formData.get("id")));
  if (error) throw new Error(error.message);
  revalidatePath("/pengaturan");
}

