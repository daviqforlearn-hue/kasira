"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

// Logout setelah 30 menit tanpa aktivitas, termasuk saat tab lama berada di background.
const IDLE_MS = 30 * 60 * 1000;
const EVENTS = ["pointerdown", "pointermove", "keydown", "touchstart", "scroll", "wheel"] as const;

export default function IdleLogout() {
  const router = useRouter();

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let lastActivity = Date.now();
    let expired = false;

    const expire = async () => {
      if (expired) return;
      expired = true;
      clearTimeout(timer);
      await createClient().auth.signOut();
      router.replace("/login");
    };

    const reset = () => {
      if (expired) return;
      const now = Date.now();
      // Browser dapat menunda timer ketika tab di background; periksa durasi nyata
      // sebelum memperbarui aktivitas agar sesi tidak hidup kembali setelah idle.
      if (now - lastActivity >= IDLE_MS) {
        void expire();
        return;
      }
      lastActivity = now;
      clearTimeout(timer);
      timer = setTimeout(() => { void expire(); }, IDLE_MS);
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") reset();
    };

    EVENTS.forEach((event) => window.addEventListener(event, reset, { passive: true }));
    document.addEventListener("visibilitychange", onVisibilityChange);
    reset();

    return () => {
      clearTimeout(timer);
      EVENTS.forEach((event) => window.removeEventListener(event, reset));
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [router]);

  return null;
}
