"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { buttonClass } from "@/components/ui";
import { getDictionary, readLanguageCookie } from "@/lib/i18n";

export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  const [lang] = useState(readLanguageCookie);
  const t = getDictionary(lang).common;

  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
      <div className="flex w-full max-w-md flex-col items-center gap-4 rounded-lg border border-slate-200 bg-white p-8 text-center">
        <div className="text-4xl" aria-hidden>⚠️</div>
        <h1 className="text-xl font-semibold">{t.errorTitle}</h1>
        <p className="text-slate-600">{t.errorBody}</p>
        <div className="flex flex-wrap justify-center gap-3">
          <button type="button" onClick={() => retry()} className={buttonClass()}>
            {t.tryAgain}
          </button>
          <Link href="/" className={buttonClass("secondary")}>
            {t.home}
          </Link>
        </div>
      </div>
    </main>
  );
}
