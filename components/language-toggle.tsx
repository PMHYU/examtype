"use client";

import { useRouter } from "next/navigation";
import { LANGUAGES, writeLanguageCookie } from "@/lib/i18n";
import type { Language } from "@/lib/supabase/database.types";

export function LanguageToggle({ current, label }: { current: Language; label: string }) {
  const router = useRouter();

  function choose(lang: Language) {
    writeLanguageCookie(lang);
    router.refresh();
  }

  return (
    <div role="group" aria-label={label} className="inline-flex overflow-hidden rounded-md border border-slate-300 text-xs font-medium">
      {LANGUAGES.map((lang) => (
        <button
          key={lang}
          type="button"
          aria-pressed={current === lang}
          onClick={() => choose(lang)}
          className={`px-2.5 py-1 uppercase ${current === lang ? "bg-slate-800 text-white" : "bg-white text-slate-700 hover:bg-slate-50"}`}
        >
          {lang}
        </button>
      ))}
    </div>
  );
}
