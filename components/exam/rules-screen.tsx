"use client";

import { useState } from "react";
import type { Dictionary } from "@/lib/i18n";

export function RulesScreen({
  examTitle,
  studentName,
  onBegin,
  error,
  t,
}: {
  examTitle: string;
  studentName: string;
  onBegin: () => Promise<void>;
  error: string | null;
  t: Dictionary["student"]["rules"];
}) {
  const [pending, setPending] = useState(false);

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
      <div className="w-full max-w-lg rounded-lg border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <p className="text-sm text-slate-500">{studentName}</p>
        <h1 className="mt-1 text-2xl font-semibold">{examTitle}</h1>
        <h2 className="mt-6 font-semibold">{t.title}</h2>
        <ul className="mt-3 flex list-disc flex-col gap-2 pl-5 text-slate-700">
          <li>{t.fullscreen}</li>
          <li className="font-medium text-slate-900">{t.leave}</li>
          <li>{t.paper}</li>
          <li>{t.noPaste}</li>
          <li>{t.timer}</li>
        </ul>
        {error && (
          <p role="alert" className="mt-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
            {error}
          </p>
        )}
        <button
          type="button"
          disabled={pending}
          onClick={async () => {
            setPending(true);
            await onBegin();
            setPending(false);
          }}
          className="mt-6 w-full rounded-md bg-blue-700 px-4 py-3 text-lg font-semibold text-white hover:bg-blue-800 disabled:bg-blue-400"
        >
          {pending ? t.beginning : t.begin}
        </button>
      </div>
    </main>
  );
}
