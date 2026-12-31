import {
  authenticate,
  authFailure,
  clientState,
  fail,
  logEvent,
  ok,
  readBody,
  reload,
} from "@/lib/student-session";

export async function POST(request: Request) {
  const body = await readBody(request);
  if (!body) return fail("badRequest", 400);

  const auth = await authenticate(body.sessionId, body.token);
  if (typeof auth === "string") return authFailure(auth);
  const { admin, exam } = auth;
  let { session } = auth;

  if (!session.started_at && session.status !== "submitted") {
    const { data, error } = await admin
      .rpc("start_session", { p_session_id: session.id, p_duration_minutes: exam.duration_minutes })
      .maybeSingle();
    if (error) {
      console.error("[start] failed:", error.code, error.message);
      return fail("generic", 500);
    }
    if (data) {
      session = data;
      await logEvent(admin, session, "started", `${exam.duration_minutes + session.extra_minutes} min`);
    } else {
      session = await reload(admin, session);
    }
  }

  return ok(clientState(session, exam));
}
