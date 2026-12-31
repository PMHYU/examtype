"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Screen } from "@/components/exam/bits";
import { getDictionary, localeFor } from "@/lib/i18n";
import { Lockdown } from "@/lib/lockdown";
import { studentApi, studentStorage } from "@/lib/student-client";
import type { ClientState } from "@/lib/student-types";

export function DoneClient({ sessionId }: { sessionId: string }) {
  const router = useRouter();
  const [state, setState] = useState<ClientState | null>(null);
  const loaded = useRef(false);

  useEffect(() => {
    if (loaded.current) return;
    loaded.current = true;
    void Lockdown.exitFullscreen();

    void (async () => {
      const token = studentStorage.getToken(sessionId);
      if (!token) return router.replace("/");
      const result = await studentApi.state({ sessionId, token }, false);
      if (!result.ok) return router.replace("/");
      if (result.data.status !== "submitted") return router.replace(`/exam/${sessionId}`);
      studentStorage.forgetLast();
      studentStorage.clearDraft(sessionId);
      setState(result.data);

      for (let i = 0; i < 40 && !result.data.emailedStudentAt; i++) {
        await new Promise((r) => setTimeout(r, 3_000));
        const next = await studentApi.state({ sessionId, token }, false);
        if (next.ok) {
          setState(next.data);
          if (next.data.emailedStudentAt) break;
        }
      }
    })();
  }, [sessionId, router]);

  if (!state) {
    return (
      <Screen>
        <div className="h-10 w-10 animate-spin rounded-full border-4 border-slate-300 border-t-blue-700" aria-hidden />
      </Screen>
    );
  }

  const t = getDictionary(state.language).student.done;
  const submittedAt = state.submittedAt
    ? new Date(state.submittedAt).toLocaleString(localeFor(state.language), {
        dateStyle: "medium",
        timeStyle: "short",
      })
    : "";

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
      <div className="w-full max-w-md rounded-lg border border-green-200 bg-white p-8 text-center shadow-sm">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-green-100 text-3xl text-green-700" aria-hidden>
          ✓
        </div>
        <h1 className="mt-4 text-2xl font-semibold">{t.title}</h1>
        <dl className="mt-6 grid grid-cols-[max-content_1fr] gap-x-4 gap-y-2 text-left text-sm">
          <dt className="text-slate-500">{t.exam}</dt>
          <dd className="font-medium">{state.examTitle}</dd>
          <dt className="text-slate-500">{t.submittedAt}</dt>
          <dd className="font-medium">{submittedAt}</dd>
          <dt className="text-slate-500">{t.words}</dt>
          <dd className="font-medium">{state.wordCount}</dd>
        </dl>
        <p className={`mt-6 text-sm ${state.emailedStudentAt ? "font-medium text-green-700" : "text-slate-500"}`}>
          {state.emailedStudentAt ? t.emailSent : t.emailSending}
        </p>
        <p className="mt-2 text-sm text-slate-500">{t.close}</p>
      </div>
    </main>
  );
}
