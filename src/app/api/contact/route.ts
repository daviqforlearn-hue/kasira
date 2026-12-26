import { NextResponse } from "next/server";
import { createHmac } from "node:crypto";
import { adminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const STORE_TYPES = new Set([
  "Warung / kelontong",
  "Fashion / aksesori",
  "Elektronik",
  "Apotek / toko obat",
  "Lainnya",
]);

function jsonError(message: string, status: number) {
  return NextResponse.json({ ok: false, message }, { status });
}

export async function POST(request: Request) {
  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > 12_000) return jsonError("Pesan terlalu besar.", 413);

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return jsonError("Format permintaan tidak valid.", 400);
  }
  if (!payload || typeof payload !== "object") return jsonError("Data formulir tidak valid.", 400);

  const data = payload as Record<string, unknown>;
  if (typeof data.website === "string" && data.website.trim()) {
    return NextResponse.json({ ok: true, message: "Pesan berhasil dikirim." });
  }

  const name = typeof data.name === "string" ? data.name.trim() : "";
  const email = typeof data.email === "string" ? data.email.trim().toLowerCase() : "";
  const storeType = typeof data.store_type === "string" ? data.store_type : "";
  const message = typeof data.message === "string" ? data.message.trim() : "";
  if (name.length < 2 || name.length > 100) return jsonError("Nama harus berisi 2–100 karakter.", 422);
  if (email.length > 160 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return jsonError("Alamat email tidak valid.", 422);
  if (!STORE_TYPES.has(storeType)) return jsonError("Pilih jenis usaha yang tersedia.", 422);
  if (message.length < 10 || message.length > 2000) return jsonError("Pesan harus berisi 10–2.000 karakter.", 422);

  try {
    const supabase = adminClient();
    const forwardedIp = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
    const clientIp = forwardedIp || request.headers.get("x-real-ip")?.trim() || "unknown";
    const ipHash = createHmac("sha256", process.env.SUPABASE_SERVICE_ROLE_KEY ?? "").update(clientIp).digest("hex");
    const { data: rateData, error: rateError } = await supabase.rpc("consume_contact_rate_limit", { p_ip_hash: ipHash });
    if (rateError) {
      console.error("contact_rate_limit_unavailable", rateError.code);
      return jsonError("Layanan kontak sedang tidak tersedia. Silakan coba lagi nanti.", 503);
    }
    const rate = Array.isArray(rateData) ? rateData[0] : rateData;
    if (!rate?.allowed) {
      const retryAfter = Math.max(1, Number(rate?.retry_after_seconds ?? 900));
      return NextResponse.json(
        { ok: false, message: "Terlalu banyak pesan dari jaringan ini. Coba lagi setelah beberapa menit." },
        { status: 429, headers: { "Retry-After": String(retryAfter) } },
      );
    }
    const { error } = await supabase.from("contact_messages").insert({
      name, email, store_type: storeType, message,
    });
    if (error) {
      console.error("contact_submission_failed", error.code);
      return jsonError("Pesan belum berhasil disimpan. Silakan coba lagi beberapa saat.", 503);
    }
    return NextResponse.json({ ok: true, message: "Pesan berhasil disimpan. Terima kasih sudah menghubungi Kasira." });
  } catch (error) {
    console.error("contact_service_unavailable", error instanceof Error ? error.message : "unknown");
    return jsonError("Layanan kontak sedang tidak tersedia. Silakan coba lagi nanti.", 503);
  }
}
