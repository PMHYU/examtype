"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Screen } from "@/components/exam/bits";
import { ExamRoom } from "@/components/exam/exam-room";
import { RulesScreen } from "@/components/exam/rules-screen";
import { buttonClass } from "@/components/ui";
import type { AnswerDoc } from "@/lib/content";
import { getDictionary, readLanguageCookie } from "@/lib/i18n";
import { Lockdown } from "@/lib/lockdown";
import { studentApi, studentStorage } from "@/lib/student-client";
import type { ClientState } from "@/lib/student-types";

type View =
  | { kind: "loading" }
  | { kind: "missing" }
  | { kind: "takenOver" }
  | { kind: "error" }
  | { kind: "rules"; state: ClientState }
  | { kind: "exam"; state: ClientState; content: AnswerDoc | null; rejoined: boolean };

export function ExamClient({ sessionId }: { sessionId: string }) {
  const router = useRouter();
  const [view, setView] = useState<View>({ kind: "loading" });
  const [beginError, setBeginError] = useState<string | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [fallbackLanguage] = useState(readLanguageCookie);
  const loaded = useRef(false);

  const language = view.kind === "rules" || view.kind === "exam" ? view.state.language : fallbackLanguage;
  const dict = getDictionary(language).student;

  useEffect(() => {
    if (loaded.current) return;
    loaded.current = true;

    void (async () => {
      const storedToken = studentStorage.getToken(sessionId);
      if (!storedToken) return setView({ kind: "missing" });
      setToken(storedToken);

      const result = await studentApi.state({ sessionId, token: storedToken }, true);
      if (!result.ok) {
        if (result.error === "sessionMissing") return setView({ kind: "missing" });
        if (result.error === "sessionTakenOver") return setView({ kind: "takenOver" });
        return setView({ kind: "error" });
      }

      const state = result.data;
      if (state.status === "submitted") return router.replace(`/done/${sessionId}`);
      if (!state.startedAt) return setView({ kind: "rules", state });
      setView({ kind: "exam", state, content: newestContent(sessionId, state), rejoined: true });
    })();
  }, [sessionId, router]);

  async function begin() {
    if (!token) return;
    const isTest = view.kind === "rules" && view.state.noLock;
    if (!isTest) void Lockdown.enterFullscreen();
    setBeginError(null);
    const result = await studentApi.start({ sessionId, token });
    if (!result.ok) {
      setBeginError(dict.errors[result.error] ?? dict.errors.generic);
      return;
    }
    setView({ kind: "exam", state: result.data, content: null, rejoined: false });
  }

  switch (view.kind) {
    case "loading":
      return (
        <Screen>
          <div className="h-10 w-10 animate-spin rounded-full border-4 border-slate-300 border-t-blue-700" aria-hidden />
        </Screen>
      );
    case "missing":
    case "takenOver":
    case "error": {
      const title = view.kind === "takenOver" ? dict.exam.takenOverTitle : dict.exam.missingTitle;
      const body =
        view.kind === "takenOver" ? dict.exam.takenOverBody : view.kind === "error" ? dict.errors.network : dict.exam.missingBody;
      return (
        <Screen>
          <h1 className="text-2xl font-semibold">{title}</h1>
          <p className="text-slate-600">{body}</p>
          {view.kind !== "takenOver" && (
            <Link href="/" className={buttonClass()}>
              {dict.exam.backToStart}
            </Link>
          )}
        </Screen>
      );
    }
    case "rules":
      return (
        <RulesScreen
          examTitle={view.state.examTitle}
          studentName={view.state.studentName}
          onBegin={begin}
          error={beginError}
          t={dict.rules}
        />
      );
    case "exam":
      return (
        <ExamRoom
          auth={{ sessionId, token: token! }}
          initial={view.state}
          initialContent={view.content}
          rejoined={view.rejoined}
          dict={dict}
          onFinished={() => router.replace(`/done/${sessionId}`)}
          onTakenOver={() => setView({ kind: "takenOver" })}
        />
      );
  }
}

function newestContent(sessionId: string, state: ClientState): AnswerDoc | null {
  const draft = studentStorage.getDraft(sessionId);
  const serverSavedAt = state.lastSavedAt ? new Date(state.lastSavedAt).getTime() : 0;
  if (draft && draft.savedAt > serverSavedAt + 1_000) return draft.content;
  return state.content ?? null;
}
