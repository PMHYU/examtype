import { LEAVE_REASONS, type LeaveReason } from "@/lib/student-types";
import {
  authenticate,
  authFailure,
  canStillWrite,
  clientState,
  fail,
  logEvent,
  ok,
  readBody,
  reload,
  saveContent,
} from "@/lib/student-session";

export async function POST(request: Request) {
  const body = await readBody(request);
  if (!body) return fail("badRequest", 400);

  const reasons = (Array.isArray(body.reasons) ? body.reasons : []).filter(
    (r): r is LeaveReason => LEAVE_REASONS.includes(r as LeaveReason),
  );
  if (reasons.length === 0) return fail("badRequest", 400);

  const auth = await authenticate(body.sessionId, body.token);
  if (typeof auth === "string") return authFailure(auth);
  const { admin, exam } = auth;
  let { session } = auth;

  if (session.no_lock) return ok(clientState(session, exam));

  if (session.status !== "writing" || !session.started_at) {
    return ok(clientState(session, exam));
  }

  if (body.content !== undefined && canStillWrite(session)) {
    const updated = await saveContent(admin, session, body.content);
    if (updated) session = updated;
  }

  const { data } = await admin
    .from("sessions")
    .update({ status: "locked", last_seen_at: new Date().toISOString() })
    .eq("id", session.id)
    .eq("status", "writing")
    .select("*")
    .maybeSingle();
  if (data) {
    session = data;
    await logEvent(admin, session, "locked", reasons.join(", "));
  } else {
    session = await reload(admin, session);
  }

  return ok(clientState(session, exam));
}
