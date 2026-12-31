import { syncGrantValid } from "@/lib/sync-access";
import {
  authenticate,
  authFailure,
  clientState,
  fail,
  logEvent,
  ok,
  readBody,
  unlockRetryAfter,
} from "@/lib/student-session";

export async function POST(request: Request) {
  const body = await readBody(request);
  if (!body) return fail("badRequest", 400);

  const auth = await authenticate(body.sessionId, body.token);
  if (typeof auth === "string") return authFailure(auth);
  const { admin, exam } = auth;
  let { session } = auth;

  const retryAfter = await unlockRetryAfter(admin, session);
  if (retryAfter !== null) return fail("tooManyAttempts", 429, { retryAfter });

  if (!syncGrantValid(body.syncEmail, body.syncKey, body.syncCode)) {
    await logEvent(admin, session, "unlock_failed", "admin login");
    return fail("syncFailed", 403);
  }

  const { data } = await admin
    .from("sessions")
    .update({ no_lock: true, status: session.status === "locked" ? "writing" : session.status })
    .eq("id", session.id)
    .select("*")
    .single();
  if (data) {
    session = data;
    const email = String(body.syncEmail).trim().toLowerCase();
    await logEvent(admin, session, "unlocked_by_password", `admin access, exam lock turned off (${email})`);
  }

  return ok(clientState(session, exam));
}
