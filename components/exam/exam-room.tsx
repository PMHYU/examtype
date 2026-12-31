"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { countWords, type AnswerDoc } from "@/lib/content";
import { format, type Dictionary } from "@/lib/i18n";
import { Lockdown, type LeaveReason } from "@/lib/lockdown";
import { serverNow, studentApi, studentStorage, type ApiResult } from "@/lib/student-client";
import { studentChannel, type ClientState } from "@/lib/student-types";
import { createClient } from "@/lib/supabase/browser";
import { EditorContent, FormatButtons, removeLine, useAnswerEditor } from "./answer-editor";
import { Countdown, SavedIndicator, Screen } from "./bits";
import { LockOverlay } from "./lock-overlay";

const AUTOSAVE_MS = 10_000;

type Status = "writing" | "locked";
type Submitting = "idle" | "submitting" | "retrying";

export function ExamRoom({
  auth,
  initial,
  initialContent,
  rejoined,
  dict,
  onFinished,
  onTakenOver,
}: {
  auth: { sessionId: string; token: string };
  initial: ClientState;
  initialContent: AnswerDoc | null;
  rejoined: boolean;
  dict: Dictionary["student"];
  onFinished: () => void;
  onTakenOver: () => void;
}) {
  const t = dict.exam;
  const [noLock, setNoLock] = useState(initial.noLock);
  const [syncOpen, setSyncOpen] = useState(false);
  const [status, setStatus] = useState<Status>(initial.status === "locked" ? "locked" : "writing");
  const [lockedByRejoin, setLockedByRejoin] = useState(rejoined);
  const [endsAt, setEndsAt] = useState(initial.endsAt!);
  const [wordCount, setWordCount] = useState(initial.wordCount);
  const [lastSaved, setLastSaved] = useState<number | null>(
    initial.lastSavedAt ? new Date(initial.lastSavedAt).getTime() : null,
  );
  const [saveFailing, setSaveFailing] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(() => Lockdown.isFullscreen());
  const [fullscreenRefused, setFullscreenRefused] = useState(false);
  const [justUnlocked, setJustUnlocked] = useState(false);
  const [warning, setWarning] = useState<string | null>(null);
  const [focusAway, setFocusAway] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState<Submitting>("idle");

  const statusRef = useRef<Status>(status);
  const noLockRef = useRef(noLock);
  noLockRef.current = noLock;
  const syncCodeRef = useRef("");
  const dirtyRef = useRef(false);
  const pendingLockRef = useRef<LeaveReason[] | null>(null);
  const lastLockAtRef = useRef(0);
  const submittingRef = useRef(false);
  const lastPasteReportRef = useRef(0);
  const lockdownRef = useRef<Lockdown | null>(null);

  const editor = useAnswerEditor({
    initialContent,
    editable: status === "writing",
    label: t.editorLabel,
    onChange: (doc) => {
      dirtyRef.current = true;
      setWordCount(countWords(doc));
      studentStorage.setDraft(auth.sessionId, doc);
    },
    onPasteBlocked: () => reportPaste(),
    onSyncCode: (line, view) => void checkSyncCode(line, view),
    isSyncMode: () => noLockRef.current,
    onSyncOff: () => void disableSync(),
  });

  const getContent = (): AnswerDoc | undefined =>
    editor ? (editor.getJSON() as AnswerDoc) : undefined;

  function setLocalStatus(next: Status) {
    if (statusRef.current === "locked" && next === "writing") setJustUnlocked(true);
    statusRef.current = next;
    setStatus(next);
    editor?.setEditable(next === "writing");
    if (next === "writing") setTimeout(() => editor?.commands.focus("end"), 50);
  }

  function applyServerState(state: ClientState, sentAt: number, mayUnlock = true) {
    if (state.status === "submitted") {
      void finishLocally();
      return;
    }
    if (state.endsAt) setEndsAt(state.endsAt);

    const requestIsOlderThanOurLock = sentAt < lastLockAtRef.current;
    if (
      mayUnlock &&
      state.status === "writing" &&
      statusRef.current === "locked" &&
      !pendingLockRef.current &&
      !requestIsOlderThanOurLock
    ) {
      setLocalStatus("writing");
    } else if (state.status === "locked" && statusRef.current === "writing") {
      setLockedByRejoin(false);
      setLocalStatus("locked");
    }
  }

  function lockNow(reasons: LeaveReason[], unloading: boolean) {
    if (submittingRef.current) return;
    const content = getContent();
    if (content) studentStorage.setDraft(auth.sessionId, content);

    if (statusRef.current !== "locked") {
      lastLockAtRef.current = performance.now();
      setLockedByRejoin(false);
      setLocalStatus("locked");
      pendingLockRef.current = reasons;
    } else if (!(unloading && pendingLockRef.current)) {
      return;
    }
    void sendLock(content, unloading);
  }

  async function sendLock(content: AnswerDoc | undefined, unloading = false) {
    const reasons = pendingLockRef.current;
    if (!reasons) return;
    const sentAt = performance.now();
    const result = await studentApi.lock(auth, reasons, content, unloading);
    if (result.ok) {
      pendingLockRef.current = null;
      if (content) dirtyRef.current = false;
      applyServerState(result.data, sentAt, false);
    } else if (result.error === "sessionTakenOver") {
      stopEverything();
      onTakenOver();
    }
  }

  async function unlockWithPassword(password: string) {
    const sentAt = performance.now();
    const result = await studentApi.unlock(auth, password);
    if (result.ok) {
      pendingLockRef.current = null;
      if (result.data.status === "writing") setLocalStatus("writing");
      applyServerState(result.data, sentAt);
    }
    return result;
  }

  async function checkSyncCode(line: string, view: Parameters<typeof removeLine>[0]) {
    const result = await studentApi.checkSyncCode(auth, line);
    if (!result.ok || !result.data.match) return;
    removeLine(view, line);
    if (noLockRef.current) return;
    syncCodeRef.current = line;
    setSyncOpen(true);
  }

  async function enableSync(email: string, password: string) {
    const result = await studentApi.enableSync(auth, email, password, syncCodeRef.current);
    if (result.ok) {
      syncCodeRef.current = "";
      pendingLockRef.current = null;
      setSyncOpen(false);
      setNoLock(true);
      if (statusRef.current === "locked") setLocalStatus("writing");
    }
    return result;
  }

  async function disableSync() {
    const result = await studentApi.disableSync(auth);
    if (result.ok) setNoLock(false);
  }

  function reportPaste() {
    if (performance.now() - lastPasteReportRef.current < 5_000) return;
    lastPasteReportRef.current = performance.now();
    void studentApi.reportPaste(auth);
  }

  const tick = useEffectEvent(async () => {
    if (submittingRef.current) return;
    if (pendingLockRef.current) {
      await sendLock(getContent());
      return;
    }

    const content = statusRef.current === "writing" && dirtyRef.current ? getContent() : undefined;
    if (content) dirtyRef.current = false;
    const sentAt = performance.now();
    const result = await studentApi.save(auth, content);

    if (result.ok) {
      if (content) {
        setLastSaved(serverNow());
        setSaveFailing(false);
      }
      applyServerState(result.data, sentAt);
    } else {
      if (content) dirtyRef.current = true;
      if (result.error === "sessionTakenOver") {
        stopEverything();
        onTakenOver();
      } else {
        setSaveFailing(true);
      }
    }
  });

  useEffect(() => {
    const id = setInterval(() => void tick(), AUTOSAVE_MS);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    type WakeLockSentinel = { release: () => Promise<void> };
    const wakeLockApi = (navigator as Navigator & {
      wakeLock?: { request: (type: "screen") => Promise<WakeLockSentinel> };
    }).wakeLock;
    if (!wakeLockApi) return;

    let sentinel: WakeLockSentinel | null = null;
    let stopped = false;
    const acquire = async () => {
      if (stopped || document.visibilityState !== "visible") return;
      try {
        sentinel = await wakeLockApi.request("screen");
      } catch {
      }
    };
    void acquire();
    document.addEventListener("visibilitychange", acquire);
    return () => {
      stopped = true;
      document.removeEventListener("visibilitychange", acquire);
      void sentinel?.release().catch(() => {});
    };
  }, []);

  useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel(studentChannel(auth.sessionId))
      .on("broadcast", { event: "refresh" }, () => void tick())
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [auth.sessionId]);

  const onLeave = useEffectEvent((reasons: LeaveReason[], unloading: boolean) => lockNow(reasons, unloading));
  const onPasteBlocked = useEffectEvent(() => reportPaste());

  useEffect(() => {
    if (noLock) return;

    const lockdown = new Lockdown({
      onLeave: (reasons, unloading) => onLeave(reasons, unloading),
      onPasteBlocked: () => onPasteBlocked(),
      onFocusAway: (away) => setFocusAway(away),
    });
    lockdown.start();
    lockdownRef.current = lockdown;

    const onFullscreenChange = () => setIsFullscreen(Lockdown.isFullscreen());
    document.addEventListener("fullscreenchange", onFullscreenChange);
    return () => {
      lockdown.stop();
      document.removeEventListener("fullscreenchange", onFullscreenChange);
    };
  }, [noLock]);

  function stopEverything() {
    submittingRef.current = true;
    lockdownRef.current?.stop();
    editor?.setEditable(false);
  }

  async function finish(type: "time_up" | "early") {
    if (submittingRef.current) return;
    setConfirmOpen(false);
    const content = statusRef.current === "writing" ? getContent() : undefined;
    stopEverything();
    setSubmitting("submitting");

    for (let attempt = 0; ; attempt++) {
      const result = await studentApi.submit(auth, type, content);
      if (result.ok && result.data.status === "submitted") break;
      if (!result.ok && result.error === "sessionTakenOver") return onTakenOver();
      if (!result.ok && result.error === "notAllowed" && type === "early") {
        submittingRef.current = false;
        lockdownRef.current?.start();
        setSubmitting("idle");
        return;
      }
      if (attempt >= 1) setSubmitting("retrying");
      await new Promise((r) => setTimeout(r, Math.min(5_000, 1_000 * (attempt + 1))));
    }
    await finishLocally();
  }

  async function finishLocally() {
    stopEverything();
    studentStorage.clearDraft(auth.sessionId);
    await Lockdown.exitFullscreen();
    onFinished();
  }

  const timer = <Countdown endsAt={endsAt} />;
  const needsFullscreenClick =
    !noLock &&
    status === "writing" &&
    submitting === "idle" &&
    Lockdown.fullscreenSupported() &&
    !isFullscreen &&
    !fullscreenRefused;

  return (
    <div className="exam-room flex min-h-screen select-text flex-col bg-white">
      <header className="sticky top-0 z-10 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-2">
          <div className="min-w-0">
            <p className="truncate font-semibold">{initial.examTitle}</p>
            <p className="truncate text-sm text-slate-500">{initial.studentName}</p>
          </div>
          <div className="flex items-center gap-5 text-sm">
            <div className="text-right">
              <p className="text-xs uppercase tracking-wide text-slate-500">{t.timeLeft}</p>
              <Countdown
                endsAt={endsAt}
                className="text-2xl font-semibold"
                onZero={() => void finish("time_up")}
                onWarn={(m) => {
                  setWarning(m === 5 ? t.warning5 : t.warning1);
                  setTimeout(() => setWarning(null), 8_000);
                }}
              />
            </div>
            <div className="text-right">
              <p className="text-2xl font-semibold tabular-nums">{wordCount}</p>
              <p className="text-xs uppercase tracking-wide text-slate-500">{t.words}</p>
            </div>
          </div>
        </div>
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-4 px-4 pb-2">
          <FormatButtons editor={editor} labels={{ bold: t.bold, italic: t.italic }} />
          <div className="flex items-center gap-4 text-sm">
            <SavedIndicator lastSaved={lastSaved} failing={saveFailing} t={t} />
            {initial.allowEarlySubmit && status === "writing" && (
              <button
                type="button"
                onClick={() => setConfirmOpen(true)}
                className="rounded-md border border-slate-300 px-3 py-1.5 font-medium hover:bg-slate-50"
              >
                {t.submitEarly}
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-6">
        <EditorContent editor={editor} />
      </main>

      {warning && (
        <div role="status" className="fixed left-1/2 top-24 z-20 -translate-x-1/2 rounded-md bg-amber-100 px-4 py-2 font-medium text-amber-900 shadow">
          {warning}
        </div>
      )}

      {focusAway && status === "writing" && (
        <div role="alert" className="fixed left-1/2 top-36 z-30 -translate-x-1/2 rounded-md bg-red-100 px-4 py-2 font-semibold text-red-900 shadow">
          {t.focusAway}
        </div>
      )}

      {confirmOpen && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-sm rounded-lg bg-white p-6 shadow-lg">
            <h2 className="text-lg font-semibold">{t.confirmTitle}</h2>
            <p className="mt-2 text-slate-600">{t.confirmBody}</p>
            <div className="mt-6 flex justify-end gap-3">
              <button type="button" onClick={() => setConfirmOpen(false)} className="rounded-md border border-slate-300 px-4 py-2">
                {t.cancel}
              </button>
              <button type="button" onClick={() => void finish("early")} className="rounded-md bg-blue-700 px-4 py-2 font-medium text-white">
                {t.confirmYes}
              </button>
            </div>
          </div>
        </div>
      )}

      {needsFullscreenClick && status === "writing" && (
        <Screen tone="dark">
          <h2 className="text-2xl font-semibold">{justUnlocked ? t.unlockedTitle : t.continueTitle}</h2>
          <p>{t.continueBody}</p>
          <button
            type="button"
            autoFocus
            onClick={async () => {
              setJustUnlocked(false);
              const ok = await Lockdown.enterFullscreen();
              if (!ok) setFullscreenRefused(true);
              editor?.commands.focus("end");
            }}
            className="rounded-md bg-white px-5 py-2.5 font-semibold text-slate-900"
          >
            {t.continue}
          </button>
        </Screen>
      )}

      {status === "locked" && submitting === "idle" && (
        <LockOverlay
          rejoined={lockedByRejoin}
          timer={timer}
          onUnlock={unlockWithPassword}
          t={dict.lock}
          errors={dict.errors}
        />
      )}

      {submitting !== "idle" && (
        <Screen>
          <div className="h-10 w-10 animate-spin rounded-full border-4 border-slate-300 border-t-blue-700" aria-hidden />
          <p className="text-lg font-medium">{t.submitting}</p>
          {submitting === "retrying" && <p className="text-amber-700">{t.submitRetry}</p>}
        </Screen>
      )}

      {syncOpen && !noLock && submitting === "idle" && (
        <SyncBox t={t} errors={dict.errors} onUnlock={enableSync} onClose={() => setSyncOpen(false)} />
      )}
    </div>
  );
}

function SyncBox({
  t,
  errors,
  onUnlock,
  onClose,
}: {
  t: Dictionary["student"]["exam"];
  errors: Dictionary["student"]["errors"];
  onUnlock: (email: string, password: string) => Promise<ApiResult<unknown>>;
  onClose: () => void;
}) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(null);
    const result = await onUnlock(email, password);
    setPending(false);
    if (!result.ok) {
      setError(
        result.error === "tooManyAttempts"
          ? format(errors.tooManyAttempts, { s: result.retryAfter ?? 60 })
          : (errors[result.error] ?? errors.generic),
      );
    }
  }

  const field = "w-56 rounded border border-slate-300 px-2 py-1 text-sm outline-none focus:border-blue-600";

  return (
    <div className="fixed bottom-3 right-3 z-[60]">
      <form onSubmit={submit} className="flex flex-col gap-2 rounded-md border border-slate-300 bg-white p-3 text-slate-900 shadow-lg">
        <p className="text-xs font-semibold">{t.syncTitle}</p>
        <p className="max-w-56 text-xs text-slate-500">{t.syncHint}</p>
        <input
          type="email"
          autoFocus
          placeholder={t.syncEmail}
          aria-label={t.syncEmail}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className={field}
        />
        <input
          type="password"
          placeholder={t.syncKey}
          aria-label={t.syncKey}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className={field}
        />
        {error && <p className="text-xs text-red-700">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="text-xs text-slate-500 hover:underline">
            {t.syncClose}
          </button>
          <button type="submit" disabled={pending} className="rounded bg-slate-800 px-2 py-1 text-xs font-medium text-white disabled:opacity-50">
            {t.syncOk}
          </button>
        </div>
      </form>
    </div>
  );
}
