import Link from "next/link";
import { signOut } from "@/app/teacher/actions";
import { LanguageToggle } from "@/components/language-toggle";
import { requireTeacher } from "@/lib/auth";
import { getRequestDictionary } from "@/lib/i18n-server";

export default async function TeacherLayout({
  children,
}: LayoutProps<"/teacher">) {
  const { teacher } = await requireTeacher();
  const { lang, dict } = await getRequestDictionary();

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-2 px-4 py-3">
          <Link href="/teacher" className="text-lg font-semibold">
            {dict.common.appName}
          </Link>
          <div className="flex items-center gap-4 text-sm text-slate-600">
            <span className="hidden sm:inline">{teacher.email}</span>
            <LanguageToggle current={lang} label={dict.common.language} />
            <form action={signOut}>
              <button type="submit" className="text-blue-700 hover:underline">
                {dict.teacher.nav.signOut}
              </button>
            </form>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-6">{children}</main>
    </div>
  );
}
