import { createExam } from "@/app/teacher/actions";
import { requireTeacher } from "@/lib/auth";
import { getRequestDictionary } from "@/lib/i18n-server";
import { ExamForm } from "../exam-form";

export default async function NewExamPage() {
  const { teacher } = await requireTeacher();
  const { lang, dict } = await getRequestDictionary();

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold">{dict.teacher.form.newTitle}</h1>
      <ExamForm
        mode="create"
        action={createExam}
        defaults={{
          title: "",
          class_name: "",
          duration_minutes: 60,
          results_email: teacher.email,
          allow_early_submit: false,
          language: lang,
        }}
        cancelHref="/teacher"
        t={dict.teacher.form}
        common={dict.common}
        errors={dict.errors}
      />
    </div>
  );
}
