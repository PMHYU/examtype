import { LanguageToggle } from "@/components/language-toggle";
import { getRequestDictionary } from "@/lib/i18n-server";
import { JoinForm } from "./join-form";

export default async function JoinPage() {
  const { lang, dict } = await getRequestDictionary();
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
      <div className="w-full max-w-md">
        <div className="mb-6 flex items-start justify-between">
          <div>
            <p className="text-2xl font-semibold">{dict.common.appName}</p>
            <p className="text-xs text-slate-400">Made by Danylo Motylov for RAS</p>
          </div>
          <LanguageToggle current={lang} label={dict.common.language} />
        </div>
        <JoinForm t={dict.student.join} errors={dict.student.errors} />
      </div>
    </main>
  );
}
