import { authenticate, authFailure, clientState, fail, ok, readBody } from "@/lib/student-session";

export async function POST(request: Request) {
  const body = await readBody(request);
  if (!body) return fail("badRequest", 400);

  const auth = await authenticate(body.sessionId, body.token);
  if (typeof auth === "string") return authFailure(auth);
  const { admin, exam } = auth;
  let { session } = auth;

  const { data } = await admin
    .from("sessions")
    .update({ no_lock: false })
    .eq("id", session.id)
    .select("*")
    .single();
  if (data) session = data;

  return ok(clientState(session, exam));
}
