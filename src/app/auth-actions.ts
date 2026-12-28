"use server";

import { redirect } from "next/navigation";
import { cookies, headers } from "next/headers";
import { IDLE_ACTIVITY_COOKIE } from "@/lib/idle-session";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { getCurrentRole } from "@/lib/auth-role";
import { logActivity } from "@/lib/log";

export type AuthResult = { error?: string; info?: string };

// Dipakai hanya untuk pencatatan lockout; autentikasi tetap melalui signInWithPassword.
function lockoutClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createAdminClient(url, key, {
    auth: { persistSession: false },
  });
}

function authCallbackUrl(next: string): string | undefined {
  const origin = process.env.NEXT_PUBLIC_SITE_URL ?? headers().get("origin");
  if (!origin) return undefined;
  const url = new URL("/auth/callback", origin);
  url.searchParams.set("next", next);
  return url.toString();
}

export async function forgotPassword(formData: FormData): Promise<AuthResult> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { error: "Masukkan alamat email yang valid." };
  }
  const redirectTo = authCallbackUrl("/atur-sandi");
  if (!redirectTo) return { error: "Konfigurasi alamat aplikasi belum lengkap." };

  const supabase = createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo });
  if (error) return { error: "Tautan pemulihan belum dapat dikirim. Coba beberapa saat lagi." };
  // Pesan sengaja sama, baik email ditemukan maupun tidak, untuk mencegah enumerasi akun.
  return { info: "Jika email terdaftar, tautan pemulihan akan dikirim. Periksa kotak masuk dan folder spam." };
}

export async function signupAccount(formData: FormData): Promise<AuthResult> {
  if (process.env.SIGNUP_ENABLED !== "true") {
    return { error: "Pendaftaran akun sementara ditutup sampai peluncuran Kasira." };
  }
  const accountType = String(formData.get("account_type") ?? "");
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  const storeName = String(formData.get("nama_toko") ?? "").trim();
  const storeAddress = String(formData.get("alamat_toko") ?? "").trim();
  const businessTypeChoice = String(formData.get("business_type") ?? "").trim();
  const businessTypeCustom = String(formData.get("business_type_custom") ?? "").trim();
  const allowedBusinessTypes = [
    "Toko / Retail", "Coffee Shop / Kafe", "Restoran / Rumah Makan",
    "Rental Mobil / Motor", "Rental Barang / Peralatan", "Grosir / Distributor",
    "Apotek / Toko Kesehatan", "Laundry", "Salon / Barbershop",
    "Bengkel", "Jasa / Profesional", "Minimarket", "Lainnya",
  ];
  const businessTypeLabel = businessTypeChoice === "Lainnya" ? businessTypeCustom : businessTypeChoice;
  const businessTypeCodes: Record<string, string> = {
    "Toko / Retail": "retail",
    "Coffee Shop / Kafe": "retail",
    "Restoran / Rumah Makan": "retail",
    "Rental Mobil / Motor": "rental",
    "Rental Barang / Peralatan": "rental",
    "Grosir / Distributor": "general",
    "Apotek / Toko Kesehatan": "retail",
    "Laundry": "service",
    "Salon / Barbershop": "service",
    "Bengkel": "service",
    "Jasa / Profesional": "service",
    "Minimarket": "retail",
    "Lainnya": "general",
  };
  const businessTypeCode = businessTypeCodes[businessTypeChoice] ?? "";
  const paymentMethods = formData.getAll("payment_methods").map((value) => String(value));

  if (!["pemilik", "pelanggan"].includes(accountType)) {
    return { error: "Pilih jenis akun terlebih dahulu." };
  }
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { error: "Masukkan alamat email yang valid." };
  }
  if (password.length < 8) return { error: "Kata sandi minimal 8 karakter." };
  if (accountType === "pemilik" && (!storeName || storeName.length > 100)) {
    return { error: "Nama toko wajib diisi (maksimal 100 karakter)." };
  }
  if (accountType === "pemilik" && (!storeAddress || storeAddress.length > 250)) {
    return { error: "Alamat usaha wajib diisi (maksimal 250 karakter)." };
  }
  if (accountType === "pemilik" && !allowedBusinessTypes.includes(businessTypeChoice)) {
    return { error: "Pilih jenis usaha yang tersedia." };
  }
  if (accountType === "pemilik" && (!businessTypeLabel || businessTypeLabel.length > 80 || (businessTypeChoice === "Lainnya" && businessTypeLabel.length < 2))) {
    return { error: "Jenis usaha wajib diisi (2–80 karakter)." };
  }
  const allowedPaymentMethods = ["tunai", "kartu", "transfer", "qris"];
  if (accountType === "pemilik" && (
    paymentMethods.length < 1 ||
    paymentMethods.some((method) => !allowedPaymentMethods.includes(method)) ||
    new Set(paymentMethods).size !== paymentMethods.length
  )) {
    return { error: "Pilih minimal satu metode pembayaran yang valid." };
  }

  const supabase = createClient();
  const emailRedirectTo = authCallbackUrl(accountType === "pelanggan" ? "/pelanggan" : "/kasir");
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      ...(emailRedirectTo ? { emailRedirectTo } : {}),
      data: {
        account_type: accountType,
        ...(accountType === "pemilik" ? {
          nama_toko: storeName,
          alamat_toko: storeAddress,
          business_type: businessTypeCode,
          business_type_label: businessTypeLabel,
          payment_methods: paymentMethods,
        } : {}),
      },
    },
  });
  if (error) return { error: "Pendaftaran gagal. Periksa email atau coba gunakan email lain." };

  if (!data.session) {
    return { info: "Jika email belum terdaftar, tautan konfirmasi akan dikirim. Periksa kotak masuk dan folder spam." };
  }

  const me = await getCurrentRole();
  if (!me) {
    await supabase.auth.signOut();
    return { error: "Akun dibuat, tetapi perannya belum dapat diverifikasi. Hubungi dukungan." };
  }
  cookies().set(IDLE_ACTIVITY_COOKIE, String(Date.now()), {
    httpOnly: false,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
  if (me.role === "pelanggan") redirect("/pelanggan");
  await logActivity("login");
  redirect("/kasir");
}

export async function loginAccount(formData: FormData): Promise<AuthResult> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !password) {
    return { error: "Masukkan email dan kata sandi yang valid." };
  }

  const admin = lockoutClient();
  if (!admin && process.env.NODE_ENV === "production") {
    return { error: "Konfigurasi keamanan login belum lengkap. Hubungi administrator." };
  }
  if (admin) {
    const { data: locked, error: lockoutError } = await admin.rpc("login_lockout_check", {
      p_email: email,
    });
    if (lockoutError) return { error: "Layanan keamanan login sedang bermasalah. Coba lagi beberapa saat." };
    if (locked) return { error: "Terlalu banyak percobaan login. Coba lagi setelah 15 menit." };
  }

  const supabase = createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
    if (admin) {
      const { data: lockedNow, error: recordError } = await admin.rpc("login_record_failure", { p_email: email });
      if (recordError) {
        return { error: "Layanan keamanan login sedang bermasalah. Coba lagi beberapa saat." };
      }
      if (lockedNow) return { error: "Terlalu banyak percobaan login. Akun dikunci selama 15 menit." };
    }
    return { error: "Email atau kata sandi salah. Jika belum punya akun, pilih Daftar." };
  }

  if (admin) {
    const { error: clearError } = await admin.rpc("login_record_success", { p_email: email });
    if (clearError) {
      await supabase.auth.signOut();
      return { error: "Sesi login belum dapat diamankan. Coba lagi beberapa saat." };
    }
  }
  const me = await getCurrentRole();
  if (!me) {
    await supabase.auth.signOut();
    return { error: "Akun belum memiliki peran atau toko aktif. Hubungi pemilik toko." };
  }
  cookies().set(IDLE_ACTIVITY_COOKIE, String(Date.now()), {
    httpOnly: false,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
  if (me.role === "pelanggan") redirect("/pelanggan");
  await logActivity("login");
  redirect("/kasir");
}
