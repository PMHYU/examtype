import "server-only";

import { studentChannel } from "@/lib/student-types";
import { createAdminClient } from "@/lib/supabase/admin";

export async function notifyStudent(sessionId: string, reason: "unlocked" | "time_changed" | "submitted") {
  const admin = createAdminClient();
  const channel = admin.channel(studentChannel(sessionId));
  try {
    const result = await channel.httpSend("refresh", { reason }, { timeout: 5_000 });
    if (!result.success) console.error("[notify] failed:", result.status, result.error);
  } catch (err) {
    console.error("[notify] failed:", err instanceof Error ? err.message : err);
  } finally {
    await admin.removeChannel(channel);
  }
}
