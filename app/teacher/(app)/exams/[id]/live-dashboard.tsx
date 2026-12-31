"use client";

import type { RealtimeChannel, RealtimePostgresChangesPayload } from "@supabase/supabase-js";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import {
  addExtraTime,
  forceSubmit,
  retryEmails,
  unlockSession,
  type SessionActionResult,
} from "@/app/teacher/session-actions";
import { formatRemaining } from "@/components/exam/bits";
import { Modal } from "@/components/modal";
import { useAlertSound, useTitleFlash } from "@/components/teacher/alerts";
import { Button, inputClass } from "@/components/ui";
import { format, type Dictionary } from "@/lib/i18n";
import { createClient } from "@/lib/supabase/browser";
import type { EventRow, SessionRow } from "@/lib/supabase/database.types";

const DISCONNECTED_AFTER_MS = 30_000;
const POLL_MS = 15_000;
const MAX_EMAIL_ATTEMPTS = 3;

type Alert = { id: number; text: string; tone: "lock" | "error" };
type Dialog = { kind: "extra" | "force"; row: SessionRow } | null;

export function LiveDashboard({
  examId,
  initialSessions,
  initialLeaveCounts,
  t,
  errors,
}: {
  examId: string;
  initialSessions: SessionRow[];
  initialLeaveCounts: Record<string, number>;
  t: Dictionary["teacher"]["dashboard"];
  errors: Dictionary["errors"];
}) {
  const [rows, setRows] = useState(initialSessions);
  const [leaves, setLeaves] = useState(initialLeaveCounts);
  const [live, setLive] = useState(false);
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [soundOn, setSoundOn] = useState(true);
  const [busy, setBusy] = useState<Record<string, boolean>>({});
  const [dialog, setDialog] = useState<Dialog>(null);
  const [now, setNow] = useState(() => Date.now());
  const rowsRef = useRef(rows);
  useEffect(() => {
    rowsRef.current = rows;
  }, [rows]);

  const beep = useAlertSound(soundOn);
  const flashTitle = useTitleFlash();

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  function upsert(row: SessionRow) {
    setRows((prev) => {
      const others = prev.filter((r) => r.id !== row.id);
      return [...others, row].sort((a, b) => a.created_at.localeCompare(b.created_at));
    });
  }

  function pushAlert(text: string, tone: Alert["tone"]) {
    const id = Date.now() + Math.random();
    setAlerts((prev) => [...prev.slice(-4), { id, text, tone }]);
    setTimeout(() => setAlerts((prev) => prev.filter((a) => a.id !== id)), 20_000);
  }

  const refetch = useEffectEvent(async () => {
    const supabase = createClient();
    const [{ data: sessions }, { data: events }] = await Promise.all([
      supabase.from("sessions").select("*").eq("exam_id", examId).order("created_at"),
      supabase.from("events").select("session_id").eq("exam_id", examId).eq("type", "locked"),
    ]);
    if (sessions) setRows(sessions);
    if (events) setLeaves(countBySession(events));
  });

  const onSessionChange = useEffectEvent((payload: RealtimePostgresChangesPayload<SessionRow>) => {
    if (payload.eventType === "DELETE") {
      const id = (payload.old as Partial<SessionRow>).id;
      setRows((prev) => prev.filter((r) => r.id !== id));
    } else {
      upsert(payload.new);
    }
  });

  const onEvent = useEffectEvent((payload: RealtimePostgresChangesPayload<EventRow>) => {
    if (payload.eventType !== "INSERT") return;
    const event = payload.new;
    if (event.type !== "locked" && event.type !== "rejoined") return;

    if (event.type === "locked") {
      setLeaves((prev) => ({ ...prev, [event.session_id]: (prev[event.session_id] ?? 0) + 1 }));
    }
    const row = rowsRef.current.find((r) => r.id === event.session_id);
    const name = row ? shortName(row.student_name) : "?";
    pushAlert(format(event.type === "locked" ? t.alertLocked : t.alertRejoined, { name }), "lock");
    beep();
    flashTitle(format(t.titleAlert, { name }));
  });

  useEffect(() => {
    const supabase = createClient();
    let channel: RealtimeChannel | null = null;
    let cancelled = false;

    void (async () => {
      const { data } = await supabase.auth.getSession();
      if (data.session) await supabase.realtime.setAuth(data.session.access_token);
      if (cancelled) return;

      channel = supabase
        .channel(`exam:${examId}`)
        .on<SessionRow>(
          "postgres_changes",
          { event: "*", schema: "public", table: "sessions", filter: `exam_id=eq.${examId}` },
          (payload) => onSessionChange(payload),
        )
        .on<EventRow>(
          "postgres_changes",
          { event: "INSERT", schema: "public", table: "events", filter: `exam_id=eq.${examId}` },
          (payload) => onEvent(payload),
        )
        .subscribe((status) => {
          setLive(status === "SUBSCRIBED");
          if (status === "SUBSCRIBED") void refetch();
        });
    })();

    const poll = setInterval(() => void refetch(), POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(poll);
      if (channel) void supabase.removeChannel(channel);
    };
  }, [examId]);

  async function run(sessionId: string, action: () => Promise<SessionActionResult>) {
    setBusy((b) => ({ ...b, [sessionId]: true }));
    const result = await action();
    setBusy((b) => ({ ...b, [sessionId]: false }));
    if (result.ok) upsert(result.session);
    else pushAlert(errors[result.error] ?? errors.generic, "error");
  }

  function actions(row: SessionRow) {
    const isBusy = busy[row.id];
    const small = "!px-2.5 !py-1 text-xs";
    return (
      <>
        <div className="flex flex-wrap gap-1.5">
          {row.status === "locked" && (
            <Button variant="danger" className={small} disabled={isBusy} onClick={() => run(row.id, () => unlockSession(row.id))}>
              {t.unlock}
            </Button>
          )}
          {row.status !== "submitted" && (
            <Button variant="secondary" className={small} disabled={isBusy} onClick={() => setDialog({ kind: "extra", row })}>
              {t.extraTime}
            </Button>
          )}
          {row.status !== "submitted" && row.started_at && (
            <Button variant="secondary" className={small} disabled={isBusy} onClick={() => setDialog({ kind: "force", row })}>
              {t.forceSubmit}
            </Button>
          )}
          {row.status === "submitted" && row.pdf_path && (
            <a
              href={`/api/teacher/pdf/${row.id}`}
              className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium hover:bg-slate-50"
            >
              {t.downloadPdf}
            </a>
          )}
        </div>
        {row.status === "submitted" && (
          <EmailStatus row={row} t={t} busy={isBusy} onRetry={() => run(row.id, () => retryEmails(row.id))} />
        )}
      </>
    );
  }

  const counts = { writing: 0, locked: 0, submitted: 0, disconnected: 0, waiting: 0 };
  for (const row of rows) {
    const s = displayStatus(row, now);
    counts[s.disconnected ? "disconnected" : s.status]++;
  }

  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h2 className="text-lg font-semibold">
            {t.students} ({rows.length})
          </h2>
          <span className={`flex items-center gap-1.5 text-xs ${live ? "text-green-700" : "text-amber-700"}`}>
            <span className={`h-2 w-2 rounded-full ${live ? "bg-green-600" : "animate-pulse bg-amber-500"}`} />
            {live ? t.live : t.reconnecting}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-sm text-slate-600">
          {rows.length > 0 && (
            <span>
              {counts.writing} {t.status.writing.toLowerCase()} · {counts.locked} {t.status.locked} ·{" "}
              {counts.disconnected} {t.status.disconnected.toLowerCase()} · {counts.submitted}{" "}
              {t.status.submitted.toLowerCase()}
            </span>
          )}
          <button
            type="button"
            onClick={() => setSoundOn((s) => !s)}
            className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs hover:bg-slate-50"
          >
            {soundOn ? t.soundOn : t.soundOff}
          </button>
        </div>
      </div>

      {rows.length === 0 ? (
        <p className="rounded-lg border border-dashed border-slate-300 bg-white p-8 text-center text-slate-500">
          {t.empty}
        </p>
      ) : (
        <>
          <div className="hidden overflow-x-auto rounded-lg border border-slate-200 bg-white md:block">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-3 py-2 font-medium">{t.colName}</th>
                  <th className="px-3 py-2 font-medium">{t.colClass}</th>
                  <th className="px-3 py-2 font-medium">{t.colStatus}</th>
                  <th className="px-3 py-2 font-medium">{t.colTimeLeft}</th>
                  <th className="px-3 py-2 text-right font-medium">{t.colWords}</th>
                  <th className="px-3 py-2 text-right font-medium">{t.colLeaves}</th>
                  <th className="px-3 py-2 font-medium">{t.colActions}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const s = displayStatus(row, now);
                  return (
                    <tr key={row.id} className={`border-b border-slate-100 last:border-0 ${rowTone(s)}`}>
                      <td className="px-3 py-2">
                        <p className="font-medium">{row.student_name}</p>
                        <p className="text-xs text-slate-500">{row.student_email}</p>
                      </td>
                      <td className="px-3 py-2">{row.class_name}</td>
                      <td className="px-3 py-2">
                        <StatusLabel status={s.status} disconnected={s.disconnected} t={t} />
                        {row.status === "submitted" && row.submit_type && (
                          <p className="text-xs text-slate-500">{t.submitType[row.submit_type]}</p>
                        )}
                      </td>
                      <td className="px-3 py-2 font-mono tabular-nums">
                        {timeLeft(row, now, t.timeUp)}
                        {row.extra_minutes > 0 && (
                          <span className="ml-1 font-sans text-xs text-slate-500">(+{row.extra_minutes})</span>
                        )}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">{row.word_count}</td>
                      <td className={`px-3 py-2 text-right tabular-nums ${leaves[row.id] ? "font-semibold text-red-700" : ""}`}>
                        {leaves[row.id] ?? 0}
                      </td>
                      <td className="px-3 py-2">{actions(row)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <ul className="flex flex-col gap-2 md:hidden">
            {rows.map((row) => {
              const s = displayStatus(row, now);
              return (
                <li key={row.id} className={`rounded-lg border border-slate-200 bg-white p-3 text-sm ${rowTone(s)}`}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate font-medium">{row.student_name}</p>
                      <p className="truncate text-xs text-slate-500">
                        {row.class_name} · {row.student_email}
                      </p>
                    </div>
                    <StatusLabel status={s.status} disconnected={s.disconnected} t={t} />
                  </div>
                  <dl className="mt-2 grid grid-cols-3 gap-2 text-xs">
                    <div>
                      <dt className="text-slate-500">{t.colTimeLeft}</dt>
                      <dd className="font-mono text-sm tabular-nums">
                        {timeLeft(row, now, t.timeUp)}
                        {row.extra_minutes > 0 && <span className="ml-1 font-sans text-xs">(+{row.extra_minutes})</span>}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">{t.colWords}</dt>
                      <dd className="text-sm tabular-nums">{row.word_count}</dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">{t.colLeaves}</dt>
                      <dd className={`text-sm tabular-nums ${leaves[row.id] ? "font-semibold text-red-700" : ""}`}>
                        {leaves[row.id] ?? 0}
                      </dd>
                    </div>
                  </dl>
                  <div className="mt-2">{actions(row)}</div>
                </li>
              );
            })}
          </ul>
        </>
      )}

      <div className="pointer-events-none fixed right-4 top-4 z-50 flex w-80 max-w-[calc(100vw-2rem)] flex-col gap-2">
        {alerts.map((a) => (
          <div
            key={a.id}
            role="alert"
            className={`pointer-events-auto flex items-start justify-between gap-3 rounded-md px-4 py-3 text-sm font-medium shadow-lg ${a.tone === "lock" ? "bg-red-700 text-white" : "bg-amber-100 text-amber-900"}`}
          >
            <span>{a.text}</span>
            <button
              type="button"
              aria-label={t.dismiss}
              onClick={() => setAlerts((prev) => prev.filter((x) => x.id !== a.id))}
              className="opacity-80 hover:opacity-100"
            >
              ✕
            </button>
          </div>
        ))}
      </div>

      {dialog?.kind === "extra" && (
        <ExtraTimeDialog
          name={dialog.row.student_name}
          t={t}
          onClose={() => setDialog(null)}
          onConfirm={(minutes) => {
            const id = dialog.row.id;
            setDialog(null);
            void run(id, () => addExtraTime(id, minutes));
          }}
        />
      )}
      {dialog?.kind === "force" && (
        <Modal title={format(t.forceTitle, { name: dialog.row.student_name })} onClose={() => setDialog(null)}>
          <p className="text-sm text-slate-600">{t.forceBody}</p>
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setDialog(null)}>
              {t.cancel}
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                const id = dialog.row.id;
                setDialog(null);
                void run(id, () => forceSubmit(id));
              }}
            >
              {t.forceConfirm}
            </Button>
          </div>
        </Modal>
      )}
    </section>
  );
}

function ExtraTimeDialog({
  name,
  t,
  onClose,
  onConfirm,
}: {
  name: string;
  t: Dictionary["teacher"]["dashboard"];
  onClose: () => void;
  onConfirm: (minutes: number) => void;
}) {
  const [minutes, setMinutes] = useState(15);
  return (
    <Modal title={format(t.extraTitle, { name })} onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onConfirm(minutes);
        }}
        className="flex flex-col gap-3"
      >
        <p className="text-sm text-slate-600">{t.extraHint}</p>
        <div className="flex gap-2">
          {[5, 10, 15, 30].map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMinutes(m)}
              className={`flex-1 rounded-md border px-2 py-1.5 text-sm ${minutes === m ? "border-blue-700 bg-blue-50 font-semibold text-blue-800" : "border-slate-300"}`}
            >
              +{m}
            </button>
          ))}
        </div>
        <label className="text-sm font-medium" htmlFor="extra-minutes">
          {t.extraMinutes}
        </label>
        <input
          id="extra-minutes"
          type="number"
          min={1}
          max={120}
          required
          value={minutes}
          onChange={(e) => setMinutes(Number(e.target.value))}
          className={inputClass}
        />
        <div className="mt-2 flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            {t.cancel}
          </Button>
          <Button type="submit">{t.extraConfirm}</Button>
        </div>
      </form>
    </Modal>
  );
}

function EmailStatus({
  row,
  t,
  busy,
  onRetry,
}: {
  row: SessionRow;
  t: Dictionary["teacher"]["dashboard"];
  busy: boolean;
  onRetry: () => void;
}) {
  if (row.emailed_teacher_at && row.emailed_student_at) {
    return <p className="mt-1 text-xs text-green-700">{t.emailed}</p>;
  }
  if (row.email_attempts < MAX_EMAIL_ATTEMPTS) {
    return <p className="mt-1 text-xs text-slate-500">{t.emailSending}</p>;
  }
  return (
    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
      <span className="font-medium text-amber-800" title={row.email_error ?? undefined}>
        {t.emailFailed}
      </span>
      <button type="button" disabled={busy} onClick={onRetry} className="text-blue-700 underline disabled:opacity-50">
        {t.resend}
      </button>
    </div>
  );
}

function StatusLabel({
  status,
  disconnected,
  t,
}: {
  status: DisplayStatus;
  disconnected: boolean;
  t: Dictionary["teacher"]["dashboard"];
}) {
  const styles: Record<DisplayStatus, string> = {
    waiting: "bg-slate-100 text-slate-700",
    writing: "bg-green-100 text-green-800",
    locked: "bg-red-600 text-white",
    submitted: "bg-blue-100 text-blue-800",
  };
  return (
    <span className="flex flex-wrap gap-1">
      <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${styles[status]}`}>{t.status[status]}</span>
      {disconnected && (
        <span className="rounded-full bg-amber-200 px-2 py-0.5 text-xs font-medium text-amber-900">
          {t.status.disconnected}
        </span>
      )}
    </span>
  );
}

type DisplayStatus = "waiting" | "writing" | "locked" | "submitted";

function displayStatus(row: SessionRow, now: number): { status: DisplayStatus; disconnected: boolean } {
  if (row.status === "submitted") return { status: "submitted", disconnected: false };
  if (!row.started_at) return { status: "waiting", disconnected: false };
  const lastSeen = row.last_seen_at ? new Date(row.last_seen_at).getTime() : 0;
  return { status: row.status, disconnected: now - lastSeen > DISCONNECTED_AFTER_MS };
}

function rowTone(s: { status: DisplayStatus; disconnected: boolean }): string {
  if (s.status === "locked") return "bg-red-50 shadow-[inset_4px_0_0_#dc2626]";
  if (s.disconnected) return "bg-amber-50 shadow-[inset_4px_0_0_#f59e0b]";
  return "";
}

function timeLeft(row: SessionRow, now: number, timeUpLabel: string): string {
  if (row.status === "submitted" || !row.ends_at) return "—";
  const ms = new Date(row.ends_at).getTime() - now;
  return ms > 0 ? formatRemaining(ms) : timeUpLabel;
}

export function shortName(full: string): string {
  const parts = full.trim().split(/\s+/);
  return parts.length < 2 ? full : `${parts[0]} ${parts[parts.length - 1][0]}.`;
}

function countBySession(events: { session_id: string }[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const e of events) counts[e.session_id] = (counts[e.session_id] ?? 0) + 1;
  return counts;
}
