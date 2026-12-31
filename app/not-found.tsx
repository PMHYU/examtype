import Link from "next/link";
import { buttonClass } from "@/components/ui";
import { getRequestDictionary } from "@/lib/i18n-server";

export default async function NotFound() {
  const { dict } = await getRequestDictionary();
  const t = dict.common;
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
      <div className="flex w-full max-w-md flex-col items-center gap-4 rounded-lg border border-slate-200 bg-white p-8 text-center">
        <p className="font-mono text-5xl font-bold text-slate-300">404</p>
        <h1 className="text-xl font-semibold">{t.notFoundTitle}</h1>
        <p className="text-slate-600">{t.notFoundBody}</p>
        <Link href="/" className={buttonClass()}>
          {t.home}
        </Link>
      </div>
    </main>
  );
}
