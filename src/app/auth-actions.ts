"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getCurrentRole } from "@/lib/auth-role";

export type AuthResult = { error?: string; info?: string };

export async function signupAccount(formData: FormData): Promise<AuthResult> {
  const accountType = String(formData.get("account_type") ?? "");
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  const storeName = String(formData.get("nama_toko") ?? "").trim();

  if (!["pemilik", "pelanggan"].includes(accountType)) {
    return { error: "Pilih jenis akun terlebih dahulu." };
  }
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { error: "Masukkan alamat email yang valid." };
  }
  if (password.length < 8) return { error: "Kata sandi minimal 8 karakter." };
  if (accountType === "pemilik" && !storeName) {
    return { error: "Nama toko wajib diisi untuk akun pemilik." };
  }

  const supabase = createClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: {
        account_type: accountType,
        ...(accountType === "pemilik" ? { nama_toko: storeName } : {}),
      },
    },
  });
  if (error) return { error: "Pendaftaran gagal. Periksa email atau coba gunakan email lain." };

  if (!data.session) {
    return { info: "Akun berhasil dibuat. Silakan cek email untuk konfirmasi sebelum masuk." };
  }

  const me = await getCurrentRole();
  if (!me) {
    await supabase.auth.signOut();
    return { error: "Akun dibuat, tetapi perannya belum dapat diverifikasi. Hubungi dukungan." };
  }
  if (me.role === "pelanggan") redirect("/pelanggan");
  redirect("/kasir");
}

export async function loginAccount(formData: FormData): Promise<AuthResult> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !password) {
    return { error: "Masukkan email dan kata sandi yang valid." };
  }

  const supabase = createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) return { error: "Email atau kata sandi salah. Jika belum punya akun, pilih Daftar." };

  const me = await getCurrentRole();
  if (!me) {
    await supabase.auth.signOut();
    return { error: "Akun belum memiliki peran atau toko aktif. Hubungi pemilik toko." };
  }
  if (me.role === "pelanggan") redirect("/pelanggan");
  redirect("/kasir");
}
