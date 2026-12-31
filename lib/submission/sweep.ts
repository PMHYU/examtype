import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";
import { MAX_EMAIL_ATTEMPTS, deliverSubmission } from "./deliver";
import { submitSession } from "./submit";

const GRACE_MS = 20_000;

export async function runSweep(budgetMs = 45_000) {
  const startedAt = Date.now();
  const admin = createAdminClient();

  const cutoff = new Date(Date.now() - GRACE_MS).toISOString();
  const { data: expired, error } = await admin
    .from("sessions")
    .select("id")
    .neq("status", "submitted")
    .lt("ends_at", cutoff)
    .limit(100);
  if (error) throw error;

  let submitted = 0;
  for (const { id } of expired ?? []) {
    if (await submitSession(id, "server_sweep", { deliver: "none" })) submitted++;
  }

  const { data: pending } = await admin
    .from("sessions")
    .select("id, emailed_teacher_at, emailed_student_at")
    .eq("status", "submitted")
    .lt("email_attempts", MAX_EMAIL_ATTEMPTS)
    .order("submitted_at")
    .limit(50);

  const result = { submitted, delivered: 0, failed: 0, skipped: 0, outOfTime: 0 };
  for (const s of pending ?? []) {
    if (s.emailed_teacher_at && s.emailed_student_at) continue;
    if (Date.now() - startedAt > budgetMs) {
      result.outOfTime++;
      continue;
    }
    const outcome = await deliverSubmission(s.id);
    if (outcome === "done") result.delivered++;
    else if (outcome === "failed") result.failed++;
    else result.skipped++;
  }
  return result;
}
