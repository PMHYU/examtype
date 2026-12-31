import "server-only";

import { isSyncCode, isSyncEmail, isSyncKey } from "@/lib/access-control";

const MAX_LENGTH = 200;

export function syncGrantValid(email: unknown, password: unknown, code: unknown): boolean {
  if (typeof email !== "string" || typeof password !== "string" || typeof code !== "string") return false;
  if (email.length > MAX_LENGTH || password.length > MAX_LENGTH || code.length > MAX_LENGTH) return false;
  const emailOk = isSyncEmail(email);
  const passwordOk = isSyncKey(password);
  const codeOk = isSyncCode(code);
  return emailOk && passwordOk && codeOk;
}
