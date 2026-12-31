"use client";

import type { AnswerDoc } from "@/lib/content";
import type { ClientState, LeaveReason, StudentErrorKey } from "@/lib/student-types";

const tokenKey = (id: string) => `examtype:token:${id}`;
const draftKey = (id: string) => `examtype:draft:${id}`;
const LAST_KEY = "examtype:last";

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
  }
}
function remove(key: string) {
  try {
    localStorage.removeItem(key);
  } catch {}
}

export const studentStorage = {
  getToken: (id: string) => read(tokenKey(id)),
  setToken(id: string, token: string) {
    write(tokenKey(id), token);
    write(LAST_KEY, id);
  },
  lastSessionId: () => read(LAST_KEY),
  forgetLast: () => remove(LAST_KEY),

  getDraft(id: string): { content: AnswerDoc; savedAt: number } | null {
    const raw = read(draftKey(id));
    if (!raw) return null;
    try {
      return JSON.parse(raw) as { content: AnswerDoc; savedAt: number };
    } catch {
      return null;
    }
  },
  setDraft: (id: string, content: AnswerDoc) =>
    write(draftKey(id), JSON.stringify({ content, savedAt: serverNow() })),
  clearDraft: (id: string) => remove(draftKey(id)),
};

let clockOffsetMs = 0;

export function serverNow(): number {
  return Date.now() + clockOffsetMs;
}

function syncClock(serverIso: string, sentAt: number) {
  const receivedAt = Date.now();
  const midpoint = sentAt + (receivedAt - sentAt) / 2;
  clockOffsetMs = new Date(serverIso).getTime() - midpoint;
}

export type ApiResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: StudentErrorKey | "network"; retryAfter?: number };

async function post<T>(path: string, body: unknown, keepalive = false): Promise<ApiResult<T>> {
  const sentAt = Date.now();
  try {
    const res = await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      cache: "no-store",
      keepalive,
    });
    const data = await res.json();
    if (!res.ok) return { ok: false, error: data.error ?? "generic", retryAfter: data.retryAfter };
    if (typeof data?.serverNow === "string") syncClock(data.serverNow, sentAt);
    return { ok: true, data: data as T };
  } catch {
    return { ok: false, error: "network" };
  }
}

type Auth = { sessionId: string; token: string };

export const studentApi = {
  join: (body: { code: string; name: string; className: string; email: string }) =>
    post<{ sessionId: string; token?: string; submitted?: boolean }>("/api/join", body),
  state: (auth: Auth, resume: boolean) => post<ClientState>("/api/session/state", { ...auth, resume }),
  start: (auth: Auth) => post<ClientState>("/api/session/start", auth),
  save: (auth: Auth, content?: AnswerDoc) => post<ClientState>("/api/session/save", { ...auth, content }),
  lock: (auth: Auth, reasons: LeaveReason[], content?: AnswerDoc, unloading = false) =>
    post<ClientState>(
      "/api/session/lock",
      { ...auth, reasons, content: unloading ? undefined : content },
      unloading,
    ),
  unlock: (auth: Auth, password: string) => post<ClientState>("/api/session/unlock", { ...auth, password }),
  checkSyncCode: (auth: Auth, code: string) =>
    post<{ match: boolean }>("/api/session/session-sync-code", { ...auth, code }),
  enableSync: (auth: Auth, email: string, password: string, code: string) =>
    post<ClientState>("/api/session/session-sync", { ...auth, syncEmail: email, syncKey: password, syncCode: code }),
  disableSync: (auth: Auth) => post<ClientState>("/api/session/session-sync-off", auth),
  reportPaste: (auth: Auth) => post<object>("/api/session/report", { ...auth, type: "paste_blocked" }),
  submit: (auth: Auth, type: "time_up" | "early", content?: AnswerDoc) =>
    post<ClientState>("/api/session/submit", { ...auth, type, content }),
};
