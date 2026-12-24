"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

// Keluar otomatis setelah 30 menit tanpa aktivitas (sesuai NFR-002 di SRS)
const IDLE_MS = 30 * 60 * 1000;
const EVENTS = ["mousedown", "keydown", "touchstart", "scroll"] as const;

export default function IdleLogout() {
  const router = useRouter();

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;

    const expire = async () => {
      await createClient().auth.signOut();
      router.push("/login");
    };
    const reset = () => {
      clearTimeout(timer);
      timer = setTimeout(expire, IDLE_MS);
    };

    EVENTS.forEach((e) => window.addEventListener(e, reset, { passive: true }));
    reset();
    return () => {
      clearTimeout(timer);
      EVENTS.forEach((e) => window.removeEventListener(e, reset));
    };
  }, [router]);

  return null;
}
