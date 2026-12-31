"use server";

import bcrypt from "bcryptjs";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireTeacher } from "@/lib/auth";
import { generateExamCode } from "@/lib/exam-code";
import type { ErrorKey } from "@/lib/i18n";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import type { ExamStatus, Language } from "@/lib/supabase/database.types";
import { field, isValidEmail } from "@/lib/validation";

export type FormState = {
  error: ErrorKey | null;
  values?: Record<string, string>;
};

function fail(error: ErrorKey, formData: FormData): FormState {
  const values: Record<string, string> = {};
  formData.forEach((value, key) => {
    if (typeof value === "string" && !key.includes("password") && !key.startsWith("$")) {
      values[key] = value;
    }
  });
  return { error, values };
}

function logFailure(
  where: string,
  error: { code?: string; message?: string; status?: number } | null,
) {
  console.error(`[teacher] ${where} failed:`, error?.status, error?.code, error?.message);
}

export async function signIn(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const email = field(formData, "email");
  const password = String(formData.get("password") ?? "");
  if (!isValidEmail(email)) return fail("emailInvalid", formData);

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
    if (error.code === "invalid_credentials") return fail("invalidLogin", formData);
    logFailure("signIn", error);
    return fail("generic", formData);
  }

  redirect("/teacher");
}

export async function signUp(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const name = field(formData, "name");
  const email = field(formData, "email");
  const password = String(formData.get("password") ?? "");
  if (!name) return fail("nameRequired", formData);
  if (!isValidEmail(email)) return fail("emailInvalid", formData);
  if (password.length < 8) return fail("passwordTooShort", formData);

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { data: { name } },
  });
  if (error) {
    if (error.code === "user_already_exists") return fail("emailTaken", formData);
    if (error.code === "weak_password") return fail("passwordTooShort", formData);
    logFailure("signUp", error);
    return fail("generic", formData);
  }
  if (!data.session) return fail("confirmEmailOn", formData);

  redirect("/teacher");
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/teacher/login");
}

type ExamInput = {
  title: string;
  class_name: string;
  duration_minutes: number;
  results_email: string;
  allow_early_submit: boolean;
  language: Language;
};

function readExamForm(
  formData: FormData,
): { input: ExamInput; password: string } | { error: ErrorKey } {
  const title = field(formData, "title");
  const class_name = field(formData, "class_name");
  const duration = Number(field(formData, "duration_minutes"));
  const results_email = field(formData, "results_email");
  const password = String(formData.get("unlock_password") ?? "");

  if (!title) return { error: "titleRequired" };
  if (!class_name) return { error: "classRequired" };
  if (!Number.isInteger(duration) || duration < 1 || duration > 600) {
    return { error: "durationInvalid" };
  }
  if (!isValidEmail(results_email)) return { error: "resultsEmailInvalid" };

  return {
    input: {
      title: title.slice(0, 200),
      class_name: class_name.slice(0, 100),
      duration_minutes: duration,
      results_email,
      allow_early_submit: formData.get("allow_early_submit") === "on",
      language: field(formData, "language") === "fr" ? "fr" : "en",
    },
    password,
  };
}

export async function createExam(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const { supabase, teacher } = await requireTeacher();

  const parsed = readExamForm(formData);
  if ("error" in parsed) return fail(parsed.error, formData);
  if (parsed.password.length < 6) return fail("unlockPasswordTooShort", formData);

  let examId: string | null = null;
  for (let attempt = 0; attempt < 5 && !examId; attempt++) {
    const { data, error } = await supabase
      .from("exams")
      .insert({
        ...parsed.input,
        teacher_id: teacher.id,
        code: generateExamCode(parsed.input.title),
      })
      .select("id")
      .single();
    if (data) examId = data.id;
    else if (error?.code !== "23505") {
      logFailure("createExam", error);
      return fail("generic", formData);
    }
  }
  if (!examId) return fail("generic", formData);

  const hash = await bcrypt.hash(parsed.password, 10);
  const { error: secretError } = await createAdminClient()
    .from("exam_secrets")
    .insert({ exam_id: examId, unlock_password_hash: hash });
  if (secretError) {
    logFailure("createExam/secret", secretError);
    await supabase.from("exams").delete().eq("id", examId);
    return fail("generic", formData);
  }

  revalidatePath("/teacher");
  redirect(`/teacher/exams/${examId}`);
}

export async function updateExam(
  examId: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const { supabase } = await requireTeacher();

  const parsed = readExamForm(formData);
  if ("error" in parsed) return fail(parsed.error, formData);
  if (parsed.password && parsed.password.length < 6) {
    return fail("unlockPasswordTooShort", formData);
  }

  const { data, error } = await supabase
    .from("exams")
    .update(parsed.input)
    .eq("id", examId)
    .select("id")
    .maybeSingle();
  if (error) {
    logFailure("updateExam", error);
    return fail("generic", formData);
  }
  if (!data) return fail("examNotFound", formData);

  if (parsed.password) {
    const hash = await bcrypt.hash(parsed.password, 10);
    const { error: secretError } = await createAdminClient()
      .from("exam_secrets")
      .update({ unlock_password_hash: hash })
      .eq("exam_id", examId);
    if (secretError) {
      logFailure("updateExam/secret", secretError);
      return fail("generic", formData);
    }
  }

  revalidatePath("/teacher");
  revalidatePath(`/teacher/exams/${examId}`);
  redirect(`/teacher/exams/${examId}`);
}

export async function setExamStatus(examId: string, status: ExamStatus) {
  const { supabase } = await requireTeacher();
  if (!["draft", "open", "closed"].includes(status)) return;
  const { error } = await supabase.from("exams").update({ status }).eq("id", examId);
  if (error) logFailure("setExamStatus", error);
  revalidatePath("/teacher");
  revalidatePath(`/teacher/exams/${examId}`);
}
