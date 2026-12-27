import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { IDLE_ACTIVITY_COOKIE, IDLE_SESSION_MS, parseActivityTimestamp } from "@/lib/idle-session";

const PROTECTED = [
  "/kasir", "/produk", "/stok", "/laporan", "/riwayat",
  "/pengaturan", "/promosi", "/rental", "/notifikasi", "/pelanggan",
];

export async function middleware(request: NextRequest) {
  let response = NextResponse.next({ request });
  let idleRedirectUrl: URL | null = null;

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet: { name: string; value: string; options: CookieOptions }[]) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = idleRedirectUrl
            ? NextResponse.redirect(idleRedirectUrl)
            : NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const path = request.nextUrl.pathname;
  const isProtected = PROTECTED.some((p) => path.startsWith(p));

  if (user && (isProtected || path === "/login")) {
    const activityCookie = request.cookies.get(IDLE_ACTIVITY_COOKIE)?.value ?? null;
    const lastActivity = parseActivityTimestamp(activityCookie, Date.now());
    if (activityCookie && (lastActivity === null || Date.now() - lastActivity >= IDLE_SESSION_MS)) {
      const url = request.nextUrl.clone();
      url.pathname = "/login";
      url.searchParams.set("reason", "idle");
      idleRedirectUrl = url;
      response = NextResponse.redirect(url);
      try {
        await supabase.auth.signOut();
      } catch {
        // The stale activity cookie keeps this request blocked if auth is temporarily unavailable.
      }
      return response;
    }
    if (!activityCookie) {
      response.cookies.set(IDLE_ACTIVITY_COOKIE, String(Date.now()), {
        httpOnly: false,
        secure: request.nextUrl.protocol === "https:",
        sameSite: "lax",
        path: "/",
        maxAge: 60 * 60 * 24 * 30,
      });
    }
  }

  if (isProtected && !user) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    return NextResponse.redirect(url);
  }

  if (path === "/login" && user) {
    // Resolve store access from database as well, so existing owners and
    // staff accounts continue to work even if their JWT predates metadata changes.
    const { data: owned } = await supabase
      .from("stores")
      .select("id")
      .eq("owner_id", user.id)
      .maybeSingle();
    const { data: member } = owned
      ? { data: null }
      : await supabase
          .from("store_members")
          .select("user_id")
          .eq("user_id", user.id)
          .eq("active", true)
          .maybeSingle();

    if (owned || member) {
      const url = request.nextUrl.clone();
      url.pathname = "/kasir";
      return NextResponse.redirect(url);
    }

    if (user.app_metadata?.account_type === "pelanggan") {
      const url = request.nextUrl.clone();
      url.pathname = "/pelanggan";
      return NextResponse.redirect(url);
    }
  }

  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
};
