"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { format, type Dictionary } from "@/lib/i18n";
import { serverNow } from "@/lib/student-client";

export function useServerNow(ms: number): number {
  const [now, setNow] = useState(() => serverNow());
  useEffect(() => {
    const id = setInterval(() => setNow(serverNow()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}

export function formatRemaining(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = h > 0 ? String(m).padStart(2, "0") : String(m);
  return `${h > 0 ? `${h}:` : ""}${mm}:${String(s).padStart(2, "0")}`;
}

export function Countdown({
  endsAt,
  onZero,
  onWarn,
  className = "",
}: {
  endsAt: string;
  onZero?: () => void;
  onWarn?: (minutes: 5 | 1) => void;
  className?: string;
}) {
  const now = useServerNow(250);
  const remaining = new Date(endsAt).getTime() - now;
  const fired = useRef({ five: false, one: false, zero: false });

  const check = useEffectEvent(() => {
    const f = fired.current;
    if (remaining <= 0 && !f.zero) {
      f.zero = true;
      onZero?.();
    } else if (remaining <= 60_000 && remaining > 0 && !f.one) {
      f.one = f.five = true;
      onWarn?.(1);
    } else if (remaining <= 300_000 && remaining > 60_000 && !f.five) {
      f.five = true;
      onWarn?.(5);
    }
  });
  useEffect(() => check(), [remaining]);

  const urgent = remaining <= 60_000;
  return (
    <span className={`font-mono tabular-nums ${urgent ? "text-red-600" : ""} ${className}`}>
      {formatRemaining(remaining)}
    </span>
  );
}

export function SavedIndicator({
  lastSaved,
  failing,
  t,
}: {
  lastSaved: number | null;
  failing: boolean;
  t: Dictionary["student"]["exam"];
}) {
  const now = useServerNow(1000);
  if (failing) return <span className="text-amber-700">{t.notSaved}</span>;
  if (lastSaved === null) return null;
  const seconds = Math.max(0, Math.round((now - lastSaved) / 1000));
  const text =
    seconds < 2
      ? t.saved
      : seconds < 60
        ? format(t.savedAgo, { s: seconds })
        : format(t.savedMinAgo, { m: Math.floor(seconds / 60) });
  return <span className="text-slate-500">{text}</span>;
}

export function Screen({ children, tone = "neutral" }: { children: React.ReactNode; tone?: "neutral" | "dark" }) {
  return (
    <div
      className={`fixed inset-0 z-50 flex items-center justify-center p-4 ${tone === "dark" ? "bg-slate-900/95 text-white" : "bg-slate-50"}`}
    >
      <div className="flex w-full max-w-md flex-col items-center gap-4 text-center">{children}</div>
    </div>
  );
}
