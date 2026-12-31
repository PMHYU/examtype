import Link from "next/link";
import { notFound } from "next/navigation";
import { setExamStatus } from "@/app/teacher/actions";
import { ExamStatusBadge } from "@/components/status-badge";
import { Button, buttonClass } from "@/components/ui";
import { requireTeacher } from "@/lib/auth";
import { getRequestDictionary } from "@/lib/i18n-server";
import { LiveDashboard } from "./live-dashboard";

export default async function ExamPage({ params }: PageProps<"/teacher/exams/[id]">) {
  const { id } = await params;
  const { supabase } = await requireTeacher();
  const { dict } = await getRequestDictionary();
  const t = dict.teacher.exam;

  const { data: exam } = await supabase.from("exams").select("*").eq("id", id).maybeSingle();
  if (!exam) notFound();

  const [{ data: sessions }, { data: lockEvents }] = await Promise.all([
    supabase.from("sessions").select("*").eq("exam_id", exam.id).order("created_at"),
    supabase.from("events").select("session_id").eq("exam_id", exam.id).eq("type", "locked"),
  ]);
  const leaveCounts: Record<string, number> = {};
  for (const e of lockEvents ?? []) leaveCounts[e.session_id] = (leaveCounts[e.session_id] ?? 0) + 1;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <Link href="/teacher" className="text-sm text-blue-700 hover:underline">
          ← {dict.teacher.nav.myExams}
        </Link>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-semibold">{exam.title}</h1>
          <ExamStatusBadge status={exam.status} label={dict.teacher.status[exam.status]} />
        </div>
        <p className="text-slate-600">
          {exam.class_name} · {exam.duration_minutes} {t.minutes}
        </p>
      </div>

      <section className="flex flex-col items-center justify-between gap-4 rounded-lg border border-slate-200 bg-white p-5 sm:flex-row">
        <div className="text-center sm:text-left">
          <p className="text-sm font-medium uppercase tracking-wide text-slate-500">{t.codeLabel}</p>
          <p className="whitespace-nowrap font-mono text-4xl font-bold tracking-wider sm:text-6xl">{exam.code}</p>
          <p className="text-sm text-slate-500">{t.codeHint}</p>
        </div>
        <div className="flex flex-col items-center gap-2 sm:items-end">
          <div className="flex flex-wrap justify-center gap-2">
            {exam.status === "open" ? (
              <form action={setExamStatus.bind(null, exam.id, "closed")}>
                <Button type="submit" variant="danger">{t.close}</Button>
              </form>
            ) : (
              <form action={setExamStatus.bind(null, exam.id, "open")}>
                <Button type="submit">{exam.status === "closed" ? t.reopen : t.open}</Button>
              </form>
            )}
            <Link href={`/teacher/exams/${exam.id}/edit`} className={buttonClass("secondary")}>
              {t.edit}
            </Link>
          </div>
          <p className="max-w-xs text-center text-xs text-slate-500 sm:text-right">
            {exam.status === "open" ? t.closeHint : t.openHint}
          </p>
        </div>
      </section>

      <LiveDashboard
        examId={exam.id}
        initialSessions={sessions ?? []}
        initialLeaveCounts={leaveCounts}
        t={dict.teacher.dashboard}
        errors={dict.errors}
      />

      <details className="rounded-lg border border-slate-200 bg-white p-5">
        <summary className="cursor-pointer font-semibold">{t.settings}</summary>
        <dl className="mt-3 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[max-content_1fr]">
          <dt className="text-slate-500">{t.duration}</dt>
          <dd>{exam.duration_minutes} {t.minutes}</dd>
          <dt className="text-slate-500">{t.resultsEmail}</dt>
          <dd className="break-all">{exam.results_email}</dd>
          <dt className="text-slate-500">{t.earlySubmit}</dt>
          <dd>{exam.allow_early_submit ? t.yes : t.no}</dd>
          <dt className="text-slate-500">{t.language}</dt>
          <dd>{exam.language === "fr" ? dict.teacher.form.languageFr : dict.teacher.form.languageEn}</dd>
        </dl>
      </details>
    </div>
  );
}
