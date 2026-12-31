import {
  authenticate,
  authFailure,
  canStillWrite,
  clientState,
  fail,
  ok,
  readBody,
  saveContent,
} from "@/lib/student-session";
import { submitSession } from "@/lib/submission/submit";

export async function POST(request: Request) {
  const body = await readBody(request);
  if (!body) return fail("badRequest", 400);
  const type = body.type;
  if (type !== "time_up" && type !== "early") return fail("badRequest", 400);

  const auth = await authenticate(body.sessionId, body.token);
  if (typeof auth === "string") return authFailure(auth);
  const { admin, exam } = auth;
  let { session } = auth;

  if (session.status === "submitted") return ok(clientState(session, exam));
  if (!session.started_at || !session.ends_at) return fail("notAllowed", 403);

  if (type === "early" && (!exam.allow_early_submit || session.status !== "writing")) {
    return fail("notAllowed", 403);
  }
  if (type === "time_up" && Date.now() < new Date(session.ends_at).getTime() - 10_000) {
    return fail("notAllowed", 403);
  }

  if (body.content !== undefined && canStillWrite(session)) {
    const updated = await saveContent(admin, session, body.content);
    if (updated) session = updated;
  }

  try {
    await submitSession(session.id, type);
  } catch {
    return fail("generic", 500);
  }

  const { data: fresh } = await admin.from("sessions").select("*").eq("id", session.id).single();
  return ok(clientState(fresh ?? session, exam));
}
