import {
  authenticate,
  authFailure,
  canStillWrite,
  clientState,
  fail,
  ok,
  readBody,
  saveContent,
  touch,
} from "@/lib/student-session";

export async function POST(request: Request) {
  const body = await readBody(request);
  if (!body) return fail("badRequest", 400);

  const auth = await authenticate(body.sessionId, body.token);
  if (typeof auth === "string") return authFailure(auth);
  const { admin, exam } = auth;
  let { session } = auth;

  if (body.content !== undefined && canStillWrite(session)) {
    const updated = await saveContent(admin, session, body.content);
    if (!updated) return fail("generic", 500);
    session = updated;
  } else {
    await touch(admin, session.id);
  }

  return ok(clientState(session, exam));
}
