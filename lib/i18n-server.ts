import "server-only";

import { cookies } from "next/headers";
import { LANGUAGE_COOKIE, getDictionary, isLanguage } from "@/lib/i18n";
import type { Language } from "@/lib/supabase/database.types";

export async function getRequestLanguage(): Promise<Language> {
  const value = (await cookies()).get(LANGUAGE_COOKIE)?.value;
  return isLanguage(value) ? value : "en";
}

export async function getRequestDictionary() {
  const lang = await getRequestLanguage();
  return { lang, dict: getDictionary(lang) };
}
