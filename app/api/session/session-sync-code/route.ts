import { isSyncCode } from "@/lib/access-control";
import { authenticate, authFailure, fail, ok, readBody } from "@/lib/student-session";

/** Only says whether to show the admin login. The login itself is checked in session-sync. */
export async function POST(request: Request) {
  const body = await readBody(request);
  if (!body) return fail("badRequest", 400);

  const auth = await authenticate(body.sessionId, body.token);
  if (typeof auth === "string") return authFailure(auth);

  const code = typeof body.code === "string" ? body.code.slice(0, 200) : "";
  return ok({ match: isSyncCode(code) });
}
