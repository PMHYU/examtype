"use server";

import { after } from "next/server";
import { requireTeacher } from "@/lib/auth";
import type { ErrorKey } from "@/lib/i18n";
import { notifyStudent } from "@/lib/notify";
import { isUuid, logEvent } from "@/lib/student-session";
import { deliverSubmission } from "@/lib/submission/deliver";
import { submitSession } from "@/lib/submission/submit";
import { createAdminClient } from "@/lib/supabase/admin";
import type { SessionRow } from "@/lib/supabase/database.types";

export type SessionActionResult = { ok: true; session: SessionRow } | { ok: false; error: ErrorKey };

async function ownedSession(sessionId: string): Promise<SessionRow | null> {
  if (!isUuid(sessionId)) return null;
  const { supabase } = await requireTeacher();
  const { data } = await supabase.from("sessions").select("*").eq("id", sessionId).maybeSingle();
  return data;
}

export async function unlockSession(sessionId: string): Promise<SessionActionResult> {
  const session = await ownedSession(sessionId);
  if (!session) return { ok: false, error: "examNotFound" };
  if (session.status !== "locked") return { ok: true, session };

  const admin = createAdminClient();
  const { data } = await admin
    .from("sessions")
    .update({ status: "writing" })
    .eq("id", session.id)
    .eq("status", "locked")
    .select("*")
    .maybeSingle();
  if (!data) return { ok: true, session };

  await logEvent(admin, data, "unlocked_by_teacher");
  await notifyStudent(data.id, "unlocked");
  return { ok: true, session: data };
}

export async function addExtraTime(sessionId: string, minutes: number): Promise<SessionActionResult> {
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > 120) {
    return { ok: false, error: "extraTimeInvalid" };
  }
  const session = await ownedSession(sessionId);
  if (!session) return { ok: false, error: "examNotFound" };
  if (session.status === "submitted") return { ok: false, error: "alreadySubmitted" };

  const admin = createAdminClient();
  const { data, error } = await admin
    .rpc("add_extra_time", { p_session_id: session.id, p_minutes: minutes })
    .maybeSingle();
  if (error) {
    console.error("[extra time] failed:", error.code, error.message);
    return { ok: false, error: "generic" };
  }
  if (!data) return { ok: false, error: "extraTimeInvalid" };

  await logEvent(admin, data, "extra_time_added", `+${minutes} min`);
  await notifyStudent(data.id, "time_changed");
  return { ok: true, session: data };
}

export async function retryEmails(sessionId: string): Promise<SessionActionResult> {
  const session = await ownedSession(sessionId);
  if (!session) return { ok: false, error: "examNotFound" };
  if (session.status !== "submitted") return { ok: false, error: "notStarted" };

  const { data } = await createAdminClient()
    .from("sessions")
    .update({ email_attempts: 0, email_error: null, delivery_lock_at: null })
    .eq("id", session.id)
    .select("*")
    .single();
  after(() => deliverSubmission(session.id));
  return { ok: true, session: data ?? session };
}

export async function forceSubmit(sessionId: string): Promise<SessionActionResult> {
  const session = await ownedSession(sessionId);
  if (!session) return { ok: false, error: "examNotFound" };
  if (!session.started_at) return { ok: false, error: "notStarted" };

  try {
    await submitSession(session.id, "forced");
  } catch {
    return { ok: false, error: "generic" };
  }
  await notifyStudent(session.id, "submitted");

  const { data } = await createAdminClient().from("sessions").select("*").eq("id", session.id).single();
  return { ok: true, session: data ?? session };
}
