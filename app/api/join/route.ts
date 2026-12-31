import { normaliseExamCode } from "@/lib/exam-code";
import { fail, newToken, ok, readBody } from "@/lib/student-session";
import { createAdminClient } from "@/lib/supabase/admin";
import { isValidEmail } from "@/lib/validation";

export async function POST(request: Request) {
  const body = await readBody(request);
  if (!body) return fail("badRequest", 400);

  const code = normaliseExamCode(String(body.code ?? ""));
  const name = cleanText(body.name, 120);
  const className = cleanText(body.className, 100);
  const email = String(body.email ?? "").trim().toLowerCase();

  if (!name) return fail("nameRequired", 400);
  if (!className) return fail("classRequired", 400);
  if (!isValidEmail(email) || email.length > 254) return fail("emailInvalid", 400);

  const admin = createAdminClient();
  const { data: exam } = await admin
    .from("exams")
    .select("id, status")
    .eq("code", code)
    .maybeSingle();
  if (!exam) return fail("codeNotFound", 404);
  if (exam.status === "draft") return fail("examNotOpen", 403);

  const { data: existing } = await admin
    .from("sessions")
    .select("id, student_name, status")
    .eq("exam_id", exam.id)
    .eq("student_email", email)
    .maybeSingle();

  if (existing) {
    if (sameName(existing.student_name, name) === false) return fail("emailInUse", 409);
    if (existing.status === "submitted") return ok({ sessionId: existing.id, submitted: true });

    const { token, hash } = newToken();
    const { error } = await admin
      .from("session_private")
      .update({ session_token_hash: hash })
      .eq("session_id", existing.id);
    if (error) return fail("generic", 500);
    return ok({ sessionId: existing.id, token });
  }

  if (exam.status === "closed") return fail("examClosed", 403);

  const { data: session, error } = await admin
    .from("sessions")
    .insert({ exam_id: exam.id, student_name: name, class_name: className, student_email: email })
    .select("id")
    .single();
  if (error || !session) {
    if (error?.code === "23505") return fail("generic", 409);
    console.error("[join] insert failed:", error?.code, error?.message);
    return fail("generic", 500);
  }

  const { token, hash } = newToken();
  const { error: secretError } = await admin
    .from("session_private")
    .insert({ session_id: session.id, session_token_hash: hash });
  if (secretError) {
    await admin.from("sessions").delete().eq("id", session.id);
    return fail("generic", 500);
  }

  return ok({ sessionId: session.id, token });
}

function cleanText(value: unknown, max: number): string {
  return String(value ?? "").trim().replace(/\s+/g, " ").slice(0, max);
}

function sameName(a: string, b: string): boolean {
  const norm = (s: string) =>
    s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
  return norm(a) === norm(b);
}
