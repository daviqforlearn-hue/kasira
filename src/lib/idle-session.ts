export const IDLE_SESSION_MS = 30 * 60 * 1000;
export const IDLE_ACTIVITY_COOKIE = "kasira_last_activity";
export const IDLE_ACTIVITY_STORAGE_KEY = "kasira:last-activity";
export const IDLE_ACTIVITY_PERSIST_INTERVAL_MS = 5 * 1000;
const FUTURE_CLOCK_TOLERANCE_MS = 5 * 60 * 1000;

export function parseActivityTimestamp(value: string | null, now = Date.now()): number | null {
  if (!value) return null;
  const timestamp = Number(value);
  if (!Number.isSafeInteger(timestamp) || timestamp <= 0 || timestamp > now + FUTURE_CLOCK_TOLERANCE_MS) return null;
  return timestamp;
}

export function resolveLastActivity(cookieValue: string | null, storageValue: string | null, now = Date.now()): number {
  const cookieTimestamp = parseActivityTimestamp(cookieValue, now);
  const storageTimestamp = parseActivityTimestamp(storageValue, now);
  return Math.max(cookieTimestamp ?? 0, storageTimestamp ?? 0) || now;
}

export function isIdleSessionExpired(lastActivity: number, now = Date.now()): boolean {
  return now - lastActivity >= IDLE_SESSION_MS;
}

export function remainingIdleSessionMs(lastActivity: number, now = Date.now()): number {
  return Math.max(0, IDLE_SESSION_MS - (now - lastActivity));
}

/** Server middleware fails closed when the idle marker is missing, invalid or expired. */
export function isIdleCookieExpired(cookieValue: string | null, now = Date.now()): boolean {
  const timestamp = parseActivityTimestamp(cookieValue, now);
  return timestamp === null || isIdleSessionExpired(timestamp, now);
}
