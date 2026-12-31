"use client";

import Link from "next/link";
import { useActionState } from "react";
import type { FormState } from "@/app/teacher/actions";
import { Button, Field, FormError, buttonClass, inputClass } from "@/components/ui";
import type { Dictionary } from "@/lib/i18n";
import type { Language } from "@/lib/supabase/database.types";

export type ExamFormValues = {
  title: string;
  class_name: string;
  duration_minutes: number;
  results_email: string;
  allow_early_submit: boolean;
  language: Language;
};

export function ExamForm({
  mode,
  action,
  defaults,
  cancelHref,
  t,
  common,
  errors,
}: {
  mode: "create" | "edit";
  action: (prev: FormState, formData: FormData) => Promise<FormState>;
  defaults: ExamFormValues;
  cancelHref: string;
  t: Dictionary["teacher"]["form"];
  common: Dictionary["common"];
  errors: Dictionary["errors"];
}) {
  const [state, formAction, pending] = useActionState(action, { error: null });
  const isEdit = mode === "edit";

  const sent = state.values;
  const v = {
    title: sent?.title ?? defaults.title,
    class_name: sent?.class_name ?? defaults.class_name,
    duration_minutes: sent?.duration_minutes ?? String(defaults.duration_minutes),
    results_email: sent?.results_email ?? defaults.results_email,
    language: sent?.language ?? defaults.language,
    allow_early_submit: sent ? sent.allow_early_submit === "on" : defaults.allow_early_submit,
  };

  return (
    <form
      action={formAction}
      className="flex max-w-xl flex-col gap-5 rounded-lg border border-slate-200 bg-white p-6"
    >
      <Field label={t.title} htmlFor="title">
        <input
          id="title"
          name="title"
          required
          maxLength={200}
          defaultValue={v.title}
          placeholder={t.titlePlaceholder}
          className={inputClass}
        />
      </Field>

      <div className="grid gap-5 sm:grid-cols-2">
        <Field label={t.className} htmlFor="class_name">
          <input
            id="class_name"
            name="class_name"
            required
            maxLength={100}
            defaultValue={v.class_name}
            placeholder={t.classPlaceholder}
            className={inputClass}
          />
        </Field>
        <Field label={t.duration} htmlFor="duration_minutes">
          <input
            id="duration_minutes"
            name="duration_minutes"
            type="number"
            required
            min={1}
            max={600}
            step={1}
            defaultValue={v.duration_minutes}
            className={inputClass}
          />
        </Field>
      </div>
      <p className="-mt-3 text-sm text-slate-500">{t.durationHint}</p>

      <Field label={t.resultsEmail} htmlFor="results_email" hint={t.resultsEmailHint}>
        <input
          id="results_email"
          name="results_email"
          type="email"
          required
          defaultValue={v.results_email}
          className={inputClass}
        />
      </Field>

      <Field
        label={t.unlockPassword}
        htmlFor="unlock_password"
        hint={isEdit ? t.unlockPasswordEditHint : t.unlockPasswordHint}
      >
        <input
          id="unlock_password"
          name="unlock_password"
          type="password"
          required={!isEdit}
          minLength={6}
          autoComplete="new-password"
          className={inputClass}
        />
      </Field>

      <Field label={t.language} htmlFor="language">
        <select
          id="language"
          name="language"
          defaultValue={v.language}
          className={inputClass}
        >
          <option value="en">{t.languageEn}</option>
          <option value="fr">{t.languageFr}</option>
        </select>
      </Field>

      <label className="flex items-start gap-3">
        <input
          type="checkbox"
          name="allow_early_submit"
          defaultChecked={v.allow_early_submit}
          className="mt-1 h-4 w-4"
        />
        <span>
          <span className="font-medium">{t.allowEarlySubmit}</span>
          <span className="block text-sm text-slate-500">
            {t.allowEarlySubmitHint}
          </span>
        </span>
      </label>

      <FormError message={state.error && errors[state.error]} />

      <div className="flex gap-3">
        <Button type="submit" disabled={pending}>
          {isEdit
            ? pending ? common.saving : common.save
            : pending ? t.creating : t.create}
        </Button>
        <Link href={cancelHref} className={buttonClass("secondary")}>
          {common.cancel}
        </Link>
      </div>
    </form>
  );
}
