import Link from "next/link";
import { ExamStatusBadge } from "@/components/status-badge";
import { buttonClass } from "@/components/ui";
import { requireTeacher } from "@/lib/auth";
import { formatDate } from "@/lib/format";
import { localeFor } from "@/lib/i18n";
import { getRequestDictionary } from "@/lib/i18n-server";

export default async function MyExamsPage() {
  const { supabase } = await requireTeacher();
  const { lang, dict } = await getRequestDictionary();
  const t = dict.teacher.list;

  const { data: exams, error } = await supabase
    .from("exams")
    .select("id, title, class_name, code, status, created_at")
    .order("created_at", { ascending: false });
  if (error) throw error;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold">{t.title}</h1>
        <Link href="/teacher/exams/new" className={buttonClass()}>
          {t.newExam}
        </Link>
      </div>

      {exams.length === 0 ? (
        <p className="rounded-lg border border-dashed border-slate-300 bg-white p-8 text-center text-slate-600">
          {t.empty}
        </p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
              <tr>
                <th className="px-4 py-2 font-medium">{t.colTitle}</th>
                <th className="px-4 py-2 font-medium">{t.colClass}</th>
                <th className="px-4 py-2 font-medium">{t.colCode}</th>
                <th className="px-4 py-2 font-medium">{t.colDate}</th>
                <th className="px-4 py-2 font-medium">{t.colStatus}</th>
              </tr>
            </thead>
            <tbody>
              {exams.map((exam) => (
                <tr
                  key={exam.id}
                  className="border-b border-slate-100 last:border-0 hover:bg-slate-50"
                >
                  <td className="px-4 py-3">
                    <Link
                      href={`/teacher/exams/${exam.id}`}
                      className="font-medium text-blue-700 hover:underline"
                    >
                      {exam.title}
                    </Link>
                  </td>
                  <td className="px-4 py-3">{exam.class_name}</td>
                  <td className="px-4 py-3 font-mono">{exam.code}</td>
                  <td className="whitespace-nowrap px-4 py-3">
                    {formatDate(exam.created_at, localeFor(lang))}
                  </td>
                  <td className="px-4 py-3">
                    <ExamStatusBadge
                      status={exam.status}
                      label={dict.teacher.status[exam.status]}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
