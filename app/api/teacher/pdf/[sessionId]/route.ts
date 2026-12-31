import { isUuid } from "@/lib/student-session";
import { pdfFileName } from "@/lib/submission/pdf";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export async function GET(_request: Request, ctx: RouteContext<"/api/teacher/pdf/[sessionId]">) {
  const { sessionId } = await ctx.params;
  if (!isUuid(sessionId)) return new Response("Not found", { status: 404 });

  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims) return new Response("Sign in first", { status: 401 });

  const { data: session } = await supabase
    .from("sessions")
    .select("exam_id, student_name, class_name, submitted_at, pdf_path")
    .eq("id", sessionId)
    .maybeSingle();
  if (!session?.pdf_path || !session.submitted_at) return new Response("No PDF yet", { status: 404 });

  const { data: exam } = await supabase.from("exams").select("title").eq("id", session.exam_id).single();
  const { data: file, error } = await createAdminClient().storage.from("pdfs").download(session.pdf_path);
  if (error || !file || !exam) return new Response("PDF not found", { status: 404 });

  const filename = pdfFileName(exam.title, session.class_name, session.student_name, session.submitted_at);
  return new Response(file, {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
