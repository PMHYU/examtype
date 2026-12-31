import "server-only";

import { sanitizeDoc } from "@/lib/content";
import { formatDateTime, formatTime } from "@/lib/format";
import { format, getDictionary, localeFor } from "@/lib/i18n";
import { logEvent } from "@/lib/student-session";
import { createAdminClient } from "@/lib/supabase/admin";
import type { ExamRow, SessionRow } from "@/lib/supabase/database.types";
import { escapeHtml, sendMail } from "./email";
import { buildPdf, pdfFileName } from "./pdf";

const BUCKET = "pdfs";
export const MAX_EMAIL_ATTEMPTS = 3;

export async function deliverSubmission(sessionId: string): Promise<"done" | "skipped" | "failed"> {
  const admin = createAdminClient();
  const { data: claimed, error: claimError } = await admin
    .rpc("claim_delivery", { p_session_id: sessionId })
    .maybeSingle();
  if (claimError) {
    console.error("[deliver] claim failed:", claimError.code, claimError.message);
    return "failed";
  }
  if (!claimed) return "skipped";
  let session = claimed;

  try {
    const [{ data: exam }, { data: secret }, { data: events }] = await Promise.all([
      admin.from("exams").select("*").eq("id", session.exam_id).single(),
      admin.from("session_private").select("content_json").eq("session_id", session.id).single(),
      admin
        .from("events")
        .select("created_at, type, reason")
        .eq("session_id", session.id)
        .order("created_at"),
    ]);
    if (!exam) throw new Error("Exam not found");

    const filename = pdfFileName(exam.title, session.class_name, session.student_name, session.submitted_at!);
    let pdf: Uint8Array;
    if (session.pdf_path) {
      const { data, error } = await admin.storage.from(BUCKET).download(session.pdf_path);
      if (error || !data) throw new Error(`Could not read stored PDF: ${error?.message}`);
      pdf = new Uint8Array(await data.arrayBuffer());
    } else {
      pdf = await buildPdf({
        language: exam.language,
        schoolName: process.env.SCHOOL_NAME ?? "",
        examTitle: exam.title,
        studentName: session.student_name,
        className: session.class_name,
        studentEmail: session.student_email,
        startedAt: session.started_at,
        submittedAt: session.submitted_at!,
        durationMinutes: exam.duration_minutes,
        extraMinutes: session.extra_minutes,
        wordCount: session.word_count,
        submitType: session.submit_type ?? "time_up",
        answer: sanitizeDoc(secret?.content_json),
        events: events ?? [],
      });
      const pdfPath = `${exam.id}/${session.id}.pdf`;
      const { error } = await admin.storage
        .from(BUCKET)
        .upload(pdfPath, pdf, { contentType: "application/pdf", upsert: true });
      if (error) throw new Error(`Could not store PDF: ${error.message}`);
      session = await update(session.id, { pdf_path: pdfPath });
    }
    const attachment = { filename, content: pdf, contentType: "application/pdf" };
    const leaveAttempts = (events ?? []).filter((e) => e.type === "locked").length;

    if (!session.emailed_teacher_at) {
      await sendMail({ ...teacherEmail(exam, session, leaveAttempts), to: exam.results_email, attachments: [attachment] });
      session = await update(session.id, { emailed_teacher_at: new Date().toISOString() });
    }

    if (!session.emailed_student_at) {
      await sendMail({
        ...studentEmail(exam, session),
        to: session.student_email,
        replyTo: exam.results_email,
      });
      session = await update(session.id, { emailed_student_at: new Date().toISOString() });
    }

    await update(session.id, { delivery_lock_at: null, email_error: null });
    return "done";
  } catch (err) {
    const message = (err instanceof Error ? err.message : String(err)).slice(0, 300);
    console.error(`[deliver] attempt ${session.email_attempts} failed:`, message);
    await update(session.id, { delivery_lock_at: null, email_error: message }).catch(() => {});
    if (session.email_attempts >= MAX_EMAIL_ATTEMPTS) {
      await logEvent(admin, session, "email_failed", message);
    }
    return "failed";
  }
}

async function update(id: string, fields: Partial<SessionRow>): Promise<SessionRow> {
  const { data, error } = await createAdminClient().from("sessions").update(fields).eq("id", id).select("*").single();
  if (error || !data) throw new Error(`Could not update session: ${error?.message}`);
  return data;
}

function teacherEmail(exam: ExamRow, session: SessionRow, leaveAttempts: number) {
  const t = getDictionary(exam.language);
  const locale = localeFor(exam.language);
  const rows: [string, string][] = [
    [t.emails.teacherName, session.student_name],
    [t.emails.teacherClass, session.class_name],
    [t.emails.teacherEmail, session.student_email],
    [t.emails.teacherWords, String(session.word_count)],
    [t.emails.teacherLeaves, String(leaveAttempts)],
    [t.emails.teacherType, t.pdf.submitTypes[session.submit_type ?? "time_up"]],
    [t.emails.teacherTime, formatDateTime(session.submitted_at!, locale)],
  ];
  const subject = format(t.emails.teacherSubject, {
    title: exam.title,
    name: session.student_name,
    className: session.class_name,
  });
  const text = [t.emails.teacherIntro, "", ...rows.map(([k, v]) => `${k}: ${v}`), "", t.emails.teacherOutro, "", t.emails.signature].join("\n");
  const html = `
    <p>${escapeHtml(t.emails.teacherIntro)}</p>
    <table cellpadding="4" style="border-collapse:collapse;font-family:sans-serif;font-size:14px">
      ${rows
        .map(
          ([k, v]) =>
            `<tr><td style="color:#555;padding-right:16px">${escapeHtml(k)}</td><td><strong${
              k === t.emails.teacherLeaves && leaveAttempts > 0 ? ' style="color:#b91c1c"' : ""
            }>${escapeHtml(v)}</strong></td></tr>`,
        )
        .join("")}
    </table>
    <p>${escapeHtml(t.emails.teacherOutro)}</p>
    <p style="color:#777">${escapeHtml(t.emails.signature)}</p>`;
  return { subject, text, html };
}

function studentEmail(exam: ExamRow, session: SessionRow) {
  const t = getDictionary(exam.language).emails;
  const locale = localeFor(exam.language);
  const time = formatTime(session.submitted_at!, locale, false);
  const lines = [
    format(t.studentGreeting, { name: session.student_name }),
    format(t.studentBody, { title: exam.title, time }),
    t.studentOutro,
  ];
  return {
    subject: format(t.studentSubject, { title: exam.title }),
    text: [...lines, "", t.signature].join("\n\n"),
    html: `${lines.map((l) => `<p>${escapeHtml(l)}</p>`).join("")}<p style="color:#777">${escapeHtml(t.signature)}</p>`,
  };
}
