"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import {
  IDLE_ACTIVITY_COOKIE,
  IDLE_ACTIVITY_PERSIST_INTERVAL_MS,
  IDLE_ACTIVITY_STORAGE_KEY,
  isIdleSessionExpired,
  parseActivityTimestamp,
  remainingIdleSessionMs,
  resolveLastActivity,
} from "@/lib/idle-session";

const EVENTS = ["pointerdown", "pointermove", "keydown", "touchstart", "scroll", "wheel"] as const;
const COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 30;

function readActivityCookie(): string | null {
  const prefix = IDLE_ACTIVITY_COOKIE + "=";
  const item = document.cookie.split(";").map(value => value.trim()).find(value => value.startsWith(prefix));
  return item ? item.slice(prefix.length) : null;
}

function readStoredActivity(): string | null {
  try {
    return window.localStorage.getItem(IDLE_ACTIVITY_STORAGE_KEY);
  } catch {
    return null;
  }
}

function writeActivity(timestamp: number): void {
  try {
    window.localStorage.setItem(IDLE_ACTIVITY_STORAGE_KEY, String(timestamp));
  } catch {
    // Cookie-based fallback still preserves the last activity across reloads.
  }
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${IDLE_ACTIVITY_COOKIE}=${timestamp}; Path=/; Max-Age=${COOKIE_MAX_AGE_SECONDS}; SameSite=Lax${secure}`;
}

function clearActivity(): void {
  try {
    window.localStorage.removeItem(IDLE_ACTIVITY_STORAGE_KEY);
  } catch {
    // Continue with cookie cleanup even when storage is unavailable.
  }
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${IDLE_ACTIVITY_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax${secure}`;
}

export default function IdleLogout() {
  const router = useRouter();

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let lastActivity = resolveLastActivity(readActivityCookie(), readStoredActivity(), Date.now());
    let lastPersistedActivity = lastActivity;
    let expired = false;
    const supabase = createClient();
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (event !== "SIGNED_OUT" || expired) return;
      expired = true;
      if (timer) clearTimeout(timer);
      clearActivity();
      router.replace("/login");
    });

    const expire = async () => {
      if (expired) return;
      expired = true;
      if (timer) clearTimeout(timer);
      try {
        const { error } = await supabase.auth.signOut();
        if (error) throw error;
        clearActivity();
      } catch {
        // Keep the stale timestamp so middleware can still enforce expiry on the next request.
      }
      router.replace("/login?reason=idle");
    };

    const schedule = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => { void expire(); }, remainingIdleSessionMs(lastActivity, Date.now()));
    };

    const reset = (forcePersist = false) => {
      if (expired) return;
      const now = Date.now();
      if (isIdleSessionExpired(lastActivity, now)) {
        void expire();
        return;
      }
      lastActivity = now;
      if (forcePersist || now - lastPersistedActivity >= IDLE_ACTIVITY_PERSIST_INTERVAL_MS) {
        writeActivity(now);
        lastPersistedActivity = now;
      }
      schedule();
    };

    const onStorage = (event: StorageEvent) => {
      if (event.key !== IDLE_ACTIVITY_STORAGE_KEY) return;
      if (!event.newValue) {
        void expire();
        return;
      }
      const sharedActivity = parseActivityTimestamp(event.newValue, Date.now());
      if (sharedActivity === null || sharedActivity <= lastActivity) return;
      if (isIdleSessionExpired(sharedActivity, Date.now())) {
        void expire();
        return;
      }
      lastActivity = sharedActivity;
      schedule();
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") reset(true);
    };

    if (isIdleSessionExpired(lastActivity, Date.now())) {
      void expire();
    } else {
      writeActivity(lastActivity);
      schedule();
    }

    const activityListeners = new Map<(typeof EVENTS)[number], EventListener>();
    EVENTS.forEach(event => {
      const listener: EventListener = () => reset(event !== "pointermove");
      activityListeners.set(event, listener);
      window.addEventListener(event, listener, { passive: true });
    });
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("storage", onStorage);

    return () => {
      if (timer) clearTimeout(timer);
      activityListeners.forEach((listener, event) => window.removeEventListener(event, listener));
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("storage", onStorage);
      subscription.unsubscribe();
    };
  }, [router]);

  return null;
}
