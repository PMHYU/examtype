"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore } from "react";
import { Button, Field, FormError, buttonClass, inputClass } from "@/components/ui";
import type { Dictionary } from "@/lib/i18n";
import { studentApi, studentStorage } from "@/lib/student-client";

export function JoinForm({ t, errors }: { t: Dictionary["student"]["join"]; errors: Dictionary["student"]["errors"] }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const lastSessionId = useSyncExternalStore(
    () => () => {},
    () => studentStorage.lastSessionId(),
    () => null,
  );

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    setError(null);

    const result = await studentApi.join({
      code: String(form.get("code") ?? ""),
      name: String(form.get("name") ?? ""),
      className: String(form.get("className") ?? ""),
      email: String(form.get("email") ?? ""),
    });

    if (!result.ok) {
      setPending(false);
      setError(errors[result.error] ?? errors.generic);
      return;
    }

    const { sessionId, token, submitted } = result.data;
    if (token) studentStorage.setToken(sessionId, token);
    router.push(submitted ? `/done/${sessionId}` : `/exam/${sessionId}`);
  }

  return (
    <div className="flex flex-col gap-4">
      {lastSessionId && (
        <div className="flex flex-col gap-3 rounded-lg border border-blue-200 bg-blue-50 p-4">
          <p className="text-sm text-blue-900">{t.resumeTitle}</p>
          <Link href={`/exam/${lastSessionId}`} className={buttonClass()}>
            {t.resume}
          </Link>
        </div>
      )}

      <form
        onSubmit={onSubmit}
        className="flex flex-col gap-4 rounded-lg border border-slate-200 bg-white p-6 shadow-sm"
      >
        <h1 className="text-xl font-semibold">{t.title}</h1>
        <Field label={t.code} htmlFor="code">
          <input
            id="code"
            name="code"
            required
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            placeholder={t.codePlaceholder}
            className={`${inputClass} font-mono uppercase tracking-wider`}
          />
        </Field>
        <Field label={t.name} htmlFor="name">
          <input id="name" name="name" required maxLength={120} autoComplete="name" className={inputClass} />
        </Field>
        <Field label={t.className} htmlFor="className">
          <input id="className" name="className" required maxLength={100} className={inputClass} />
        </Field>
        <Field label={t.email} htmlFor="email" hint={t.emailHint}>
          <input id="email" name="email" type="email" required autoComplete="email" className={inputClass} />
        </Field>

        <FormError message={error} />

        <Button type="submit" disabled={pending}>
          {pending ? t.starting : t.start}
        </Button>
        <p className="text-center text-sm text-slate-500">{t.privacy}</p>
      </form>
    </div>
  );
}
