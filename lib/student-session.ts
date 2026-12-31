import "server-only";

import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { countWords, sanitizeDoc, type AnswerDoc } from "@/lib/content";
import type { ClientState, StudentErrorKey } from "@/lib/student-types";
import { createAdminClient } from "@/lib/supabase/admin";
import type { EventType, ExamRow, SessionRow } from "@/lib/supabase/database.types";

export type Admin = ReturnType<typeof createAdminClient>;

export const SAVE_GRACE_SECONDS = 15;

export function newToken(): { token: string; hash: string } {
  const token = randomBytes(32).toString("base64url");
  return { token, hash: hashToken(token) };
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID.test(value);
}

export async function readBody(request: Request): Promise<Record<string, unknown> | null> {
  const text = await request.text();
  if (text.length > 1_000_000) return null;
  try {
    const value: unknown = JSON.parse(text);
    return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export function ok(state: ClientState | Record<string, unknown>) {
  return NextResponse.json(state, { headers: { "Cache-Control": "no-store" } });
}

export function fail(error: StudentErrorKey, status: number, extra?: Record<string, unknown>) {
  return NextResponse.json({ error, ...extra }, { status, headers: { "Cache-Control": "no-store" } });
}

export type Authed = { admin: Admin; session: SessionRow; exam: ExamRow; content: AnswerDoc | null };

export async function authenticate(
  sessionId: unknown,
  token: unknown,
): Promise<Authed | "missing" | "wrong_token"> {
  if (!isUuid(sessionId) || typeof token !== "string" || token.length > 200) return "missing";

  const admin = createAdminClient();
  const [{ data: session }, { data: secret }] = await Promise.all([
    admin.from("sessions").select("*").eq("id", sessionId).maybeSingle(),
    admin.from("session_private").select("*").eq("session_id", sessionId).maybeSingle(),
  ]);
  if (!session || !secret) return "missing";

  const given = Buffer.from(hashToken(token), "hex");
  const stored = Buffer.from(secret.session_token_hash, "hex");
  if (given.length !== stored.length || !timingSafeEqual(given, stored)) return "wrong_token";

  const { data: exam } = await admin.from("exams").select("*").eq("id", session.exam_id).single();
  if (!exam) return "missing";

  return {
    admin,
    session,
    exam,
    content: secret.content_json ? sanitizeDoc(secret.content_json) : null,
  };
}

export function authFailure(result: "missing" | "wrong_token") {
  return result === "missing" ? fail("sessionMissing", 404) : fail("sessionTakenOver", 401);
}

export function clientState(
  session: SessionRow,
  exam: ExamRow,
  content?: AnswerDoc | null,
): ClientState {
  return {
    sessionId: session.id,
    examTitle: exam.title,
    studentName: session.student_name,
    language: exam.language,
    allowEarlySubmit: exam.allow_early_submit,
    status: session.status,
    startedAt: session.started_at,
    endsAt: session.ends_at,
    wordCount: session.word_count,
    lastSavedAt: session.last_saved_at,
    submittedAt: session.submitted_at,
    emailedStudentAt: session.emailed_student_at,
    noLock: session.no_lock,
    serverNow: new Date().toISOString(),
    ...(content !== undefined ? { content } : {}),
  };
}

export async function logEvent(
  admin: Admin,
  session: Pick<SessionRow, "id" | "exam_id">,
  type: EventType,
  reason: string | null = null,
) {
  const { error } = await admin
    .from("events")
    .insert({ session_id: session.id, exam_id: session.exam_id, type, reason });
  if (error) console.error("[events] insert failed:", error.code, error.message);
}

const MAX_FAILURES_PER_MINUTE = 5;

/** Seconds to wait if this session has had too many wrong passwords in the last minute, else null. */
export async function unlockRetryAfter(admin: Admin, session: Pick<SessionRow, "id">): Promise<number | null> {
  const since = new Date(Date.now() - 60_000).toISOString();
  const { data: recentFailures } = await admin
    .from("events")
    .select("created_at")
    .eq("session_id", session.id)
    .eq("type", "unlock_failed")
    .gte("created_at", since)
    .order("created_at", { ascending: true });

  if (!recentFailures || recentFailures.length < MAX_FAILURES_PER_MINUTE) return null;
  const oldest = new Date(recentFailures[0].created_at).getTime();
  return Math.max(1, Math.ceil((oldest + 60_000 - Date.now()) / 1000));
}

export function canStillWrite(session: SessionRow): boolean {
  if (session.status !== "writing" || !session.ends_at) return false;
  return Date.now() <= new Date(session.ends_at).getTime() + SAVE_GRACE_SECONDS * 1000;
}

export async function saveContent(admin: Admin, session: SessionRow, rawContent: unknown) {
  const doc = sanitizeDoc(rawContent);
  const wordCount = countWords(doc);
  const now = new Date().toISOString();

  const [{ error: e1 }, { data, error: e2 }] = await Promise.all([
    admin.from("session_private").update({ content_json: doc }).eq("session_id", session.id),
    admin
      .from("sessions")
      .update({ word_count: wordCount, last_saved_at: now, last_seen_at: now })
      .eq("id", session.id)
      .select("*")
      .single(),
  ]);
  if (e1 || e2 || !data) {
    console.error("[save] failed:", e1?.message ?? e2?.message);
    return null;
  }
  return data;
}

export async function reload(admin: Admin, session: SessionRow): Promise<SessionRow> {
  const { data } = await admin.from("sessions").select("*").eq("id", session.id).single();
  return data ?? session;
}

export async function touch(admin: Admin, sessionId: string) {
  await admin.from("sessions").update({ last_seen_at: new Date().toISOString() }).eq("id", sessionId);
}
