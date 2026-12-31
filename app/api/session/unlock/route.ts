import bcrypt from "bcryptjs";
import {
  authenticate,
  authFailure,
  clientState,
  fail,
  logEvent,
  ok,
  readBody,
  reload,
  unlockRetryAfter,
} from "@/lib/student-session";

export async function POST(request: Request) {
  const body = await readBody(request);
  if (!body) return fail("badRequest", 400);

  const auth = await authenticate(body.sessionId, body.token);
  if (typeof auth === "string") return authFailure(auth);
  const { admin, exam } = auth;
  let { session } = auth;

  if (session.status !== "locked") return ok(clientState(session, exam));

  const retryAfter = await unlockRetryAfter(admin, session);
  if (retryAfter !== null) return fail("tooManyAttempts", 429, { retryAfter });

  const password = typeof body.password === "string" ? body.password.slice(0, 200) : "";
  const { data: secret } = await admin
    .from("exam_secrets")
    .select("unlock_password_hash")
    .eq("exam_id", exam.id)
    .single();
  const correct = secret ? await bcrypt.compare(password, secret.unlock_password_hash) : false;

  if (!correct) {
    await logEvent(admin, session, "unlock_failed", "wrong password");
    return fail("wrongPassword", 403);
  }

  const { data } = await admin
    .from("sessions")
    .update({ status: "writing", last_seen_at: new Date().toISOString() })
    .eq("id", session.id)
    .eq("status", "locked")
    .select("*")
    .maybeSingle();
  if (data) {
    session = data;
    await logEvent(admin, session, "unlocked_by_password");
  } else {
    session = await reload(admin, session);
  }

  return ok(clientState(session, exam));
}
