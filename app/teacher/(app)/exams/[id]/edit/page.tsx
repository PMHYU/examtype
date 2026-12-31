import { notFound } from "next/navigation";
import { updateExam } from "@/app/teacher/actions";
import { requireTeacher } from "@/lib/auth";
import { getRequestDictionary } from "@/lib/i18n-server";
import { ExamForm } from "../../exam-form";

export default async function EditExamPage({
  params,
}: PageProps<"/teacher/exams/[id]/edit">) {
  const { id } = await params;
  const { supabase } = await requireTeacher();
  const { dict } = await getRequestDictionary();

  const { data: exam } = await supabase
    .from("exams")
    .select("title, class_name, duration_minutes, results_email, allow_early_submit, language")
    .eq("id", id)
    .maybeSingle();
  if (!exam) notFound();

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold">{dict.teacher.form.editTitle}</h1>
      <ExamForm
        mode="edit"
        action={updateExam.bind(null, id)}
        defaults={exam}
        cancelHref={`/teacher/exams/${id}`}
        t={dict.teacher.form}
        common={dict.common}
        errors={dict.errors}
      />
    </div>
  );
}
