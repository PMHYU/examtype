import "server-only";

import { createHash, timingSafeEqual } from "node:crypto";
import { isSyncCodeCandidate } from "@/lib/sync-code";

const MIN_PASSWORD_LENGTH = 12;

function sameSecret(given: string, expected: string): boolean {
  const digest = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(digest(given), digest(expected));
}

/** Emails allowed to use admin access. Only the server's ADMIN_EMAILS setting decides. */
export function isSyncEmail(email: string): boolean {
  return (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean)
    .includes(email.trim().toLowerCase());
}

/** Admin access is off unless ADMIN_ACCESS_PASSWORD is set and long enough. */
export function isSyncKey(password: string): boolean {
  const expected = process.env.ADMIN_ACCESS_PASSWORD ?? "";
  if (expected.length < MIN_PASSWORD_LENGTH) return false;
  return sameSecret(password, expected);
}

/** Admin access is off unless ADMIN_ACCESS_CODE is set and has the right shape. */
export function isSyncCode(code: string): boolean {
  const expected = process.env.ADMIN_ACCESS_CODE ?? "";
  if (!isSyncCodeCandidate(expected)) return false;
  return sameSecret(code, expected);
}
