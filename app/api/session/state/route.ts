import {
  authenticate,
  authFailure,
  clientState,
  fail,
  logEvent,
  ok,
  readBody,
  reload,
  touch,
} from "@/lib/student-session";

export async function POST(request: Request) {
  const body = await readBody(request);
  if (!body) return fail("badRequest", 400);

  const auth = await authenticate(body.sessionId, body.token);
  if (typeof auth === "string") return authFailure(auth);
  const { admin, exam, content } = auth;
  let { session } = auth;

  if (body.resume === true && !session.no_lock && session.started_at && session.status !== "submitted") {
    if (session.status === "writing") {
      const { data } = await admin
        .from("sessions")
        .update({ status: "locked" })
        .eq("id", session.id)
        .eq("status", "writing")
        .select("*")
        .maybeSingle();
      session = data ?? (await reload(admin, session));
    }
    await logEvent(admin, session, "rejoined", "exam page reopened");
  }

  await touch(admin, session.id);
  return ok(clientState(session, exam, session.status === "submitted" ? undefined : content));
}
