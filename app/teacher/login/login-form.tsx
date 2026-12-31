"use client";

import { useActionState, useState } from "react";
import { signIn, signUp, type FormState } from "@/app/teacher/actions";
import { Button, Field, FormError, inputClass } from "@/components/ui";
import type { Dictionary } from "@/lib/i18n";

const initialState: FormState = { error: null };

export function LoginForm({
  t,
  errors,
}: {
  t: Dictionary["teacher"]["login"];
  errors: Dictionary["errors"];
}) {
  const [mode, setMode] = useState<"signIn" | "signUp">("signIn");
  const [signInState, signInAction, signingIn] = useActionState(
    signIn,
    initialState,
  );
  const [signUpState, signUpAction, signingUp] = useActionState(
    signUp,
    initialState,
  );

  const isSignUp = mode === "signUp";
  const state = isSignUp ? signUpState : signInState;
  const pending = isSignUp ? signingUp : signingIn;

  return (
    <div className="rounded-lg border border-slate-200 bg-white p-6 shadow-sm">
      <h1 className="mb-4 text-xl font-semibold">
        {isSignUp ? t.signUpTitle : t.title}
      </h1>

      <form
        key={mode}
        action={isSignUp ? signUpAction : signInAction}
        className="flex flex-col gap-4"
      >
        {isSignUp && (
          <Field label={t.name} htmlFor="name">
            <input
              id="name"
              name="name"
              required
              autoComplete="name"
              defaultValue={state.values?.name}
              className={inputClass}
            />
          </Field>
        )}
        <Field label={t.email} htmlFor="email">
          <input
            id="email"
            name="email"
            type="email"
            required
            autoComplete="email"
            defaultValue={state.values?.email}
            className={inputClass}
          />
        </Field>
        <Field
          label={t.password}
          htmlFor="password"
          hint={isSignUp ? t.passwordHint : undefined}
        >
          <input
            id="password"
            name="password"
            type="password"
            required
            minLength={isSignUp ? 8 : undefined}
            autoComplete={isSignUp ? "new-password" : "current-password"}
            className={inputClass}
          />
        </Field>

        <FormError message={state.error && errors[state.error]} />

        <Button type="submit" disabled={pending}>
          {isSignUp
            ? pending ? t.signingUp : t.signUp
            : pending ? t.signingIn : t.signIn}
        </Button>
      </form>

      <button
        type="button"
        onClick={() => setMode(isSignUp ? "signIn" : "signUp")}
        className="mt-4 w-full text-center text-sm text-blue-700 hover:underline"
      >
        {isSignUp ? t.toSignIn : t.toSignUp}
      </button>
    </div>
  );
}
