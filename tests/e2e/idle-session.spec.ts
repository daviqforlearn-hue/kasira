import { expect, test } from "@playwright/test";
import {
  IDLE_SESSION_MS,
  isIdleSessionExpired,
  isIdleCookieExpired,
  parseActivityTimestamp,
  remainingIdleSessionMs,
  resolveLastActivity,
} from "../../src/lib/idle-session";

test.describe("30-minute idle session policy", () => {
  const now = 1_800_000_000_000;

  test("expires exactly at the 30-minute inactivity boundary", () => {
    expect(isIdleSessionExpired(now - IDLE_SESSION_MS, now)).toBe(true);
    expect(isIdleSessionExpired(now - IDLE_SESSION_MS + 1, now)).toBe(false);
    expect(remainingIdleSessionMs(now - 10 * 60 * 1000, now)).toBe(20 * 60 * 1000);
  });

  test("restores activity from a persisted cookie or browser storage after restart", () => {
    const last = now - 31 * 60 * 1000;
    expect(resolveLastActivity(String(last), null, now)).toBe(last);
    expect(resolveLastActivity(null, String(last), now)).toBe(last);
    expect(isIdleSessionExpired(resolveLastActivity(String(last), null, now), now)).toBe(true);
  });

  test("uses the newest activity timestamp shared by multiple tabs", () => {
    const cookie = now - 20 * 60 * 1000;
    const otherTab = now - 2 * 60 * 1000;
    expect(resolveLastActivity(String(cookie), String(otherTab), now)).toBe(otherTab);
    expect(isIdleSessionExpired(resolveLastActivity(String(cookie), String(otherTab), now), now)).toBe(false);
  });

  test("ignores malformed and implausibly future timestamps", () => {
    expect(parseActivityTimestamp("not-a-time", now)).toBeNull();
    expect(parseActivityTimestamp(String(now + 10 * 60 * 1000), now)).toBeNull();
    expect(resolveLastActivity(null, null, now)).toBe(now);
  });

  test("server guard fails closed when the activity cookie is missing or invalid", () => {
    const now = 1_800_000_000_000;
    expect(isIdleCookieExpired(null, now)).toBe(true);
    expect(isIdleCookieExpired("invalid", now)).toBe(true);
    expect(isIdleCookieExpired(String(now - IDLE_SESSION_MS), now)).toBe(true);
    expect(isIdleCookieExpired(String(now - 1000), now)).toBe(false);
  });
});
