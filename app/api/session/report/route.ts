import { authenticate, authFailure, fail, logEvent, ok, readBody } from "@/lib/student-session";

export async function POST(request: Request) {
  const body = await readBody(request);
  if (!body || body.type !== "paste_blocked") return fail("badRequest", 400);

  const auth = await authenticate(body.sessionId, body.token);
  if (typeof auth === "string") return authFailure(auth);
  const { admin, session } = auth;
  if (session.status === "submitted" || !session.started_at) return ok({});

  const { count } = await admin
    .from("events")
    .select("id", { count: "exact", head: true })
    .eq("session_id", session.id)
    .eq("type", "paste_blocked")
    .gte("created_at", new Date(Date.now() - 10_000).toISOString());

  if (!count) await logEvent(admin, session, "paste_blocked");
  return ok({});
}
