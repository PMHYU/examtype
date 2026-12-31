import "server-only";

import { after } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { logEvent } from "@/lib/student-session";
import type { SubmitType } from "@/lib/supabase/database.types";
import { deliverSubmission } from "./deliver";

export async function submitSession(
  sessionId: string,
  type: SubmitType,
  { deliver = "after" }: { deliver?: "after" | "none" } = {},
): Promise<boolean> {
  const admin = createAdminClient();
  const { data: session, error } = await admin
    .from("sessions")
    .update({ status: "submitted", submitted_at: new Date().toISOString(), submit_type: type })
    .eq("id", sessionId)
    .neq("status", "submitted")
    .select("id, exam_id")
    .maybeSingle();

  if (error) {
    console.error("[submit] update failed:", error.code, error.message);
    throw error;
  }
  if (!session) return false;

  await logEvent(admin, session, "submitted", type);
  if (deliver === "after") after(() => deliverSubmission(session.id));
  return true;
}
