"use client";

import { useState } from "react";
import { format, type Dictionary } from "@/lib/i18n";
import { Lockdown } from "@/lib/lockdown";
import type { ApiResult } from "@/lib/student-client";

export function LockOverlay({
  rejoined,
  timer,
  onUnlock,
  t,
  errors,
}: {
  rejoined: boolean;
  timer: React.ReactNode;
  onUnlock: (password: string) => Promise<ApiResult<unknown>>;
  t: Dictionary["student"]["lock"];
  errors: Dictionary["student"]["errors"];
}) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    void Lockdown.enterFullscreen();
    setPending(true);
    setError(null);
    const result = await onUnlock(password);
    setPending(false);
    if (!result.ok) {
      setPassword("");
      setError(
        result.error === "tooManyAttempts"
          ? format(errors.tooManyAttempts, { s: result.retryAfter ?? 60 })
          : (errors[result.error] ?? errors.generic),
      );
    }
  }

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="lock-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-red-950/95 p-4 text-white"
    >
      <div className="flex w-full max-w-md flex-col items-center gap-5 text-center">
        <div className="text-6xl" aria-hidden>🔒</div>
        <h2 id="lock-title" className="text-3xl font-bold">{t.title}</h2>
        <p className="text-lg">{rejoined ? t.rejoinedBody : t.body}</p>
        <div className="rounded-md bg-white/10 px-4 py-2 font-mono text-2xl">{timer}</div>
        <p className="text-sm text-red-100">{t.timerRuns}</p>

        <form onSubmit={submit} className="mt-4 flex w-full flex-col gap-3 rounded-lg bg-white p-4 text-left text-slate-900">
          <label htmlFor="unlock-password" className="text-sm font-medium">
            {t.password}
          </label>
          <input
            id="unlock-password"
            type="password"
            autoComplete="off"
            autoFocus
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full rounded-md border border-slate-300 px-3 py-2 text-base outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20"
          />
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
          <button
            type="submit"
            disabled={pending || password.length === 0}
            className="rounded-md bg-slate-900 px-4 py-2 font-medium text-white hover:bg-slate-800 disabled:opacity-50"
          >
            {pending ? t.unlocking : t.unlock}
          </button>
        </form>
      </div>
    </div>
  );
}
