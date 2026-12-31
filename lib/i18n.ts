import en from "@/locales/en.json";
import frJson from "@/locales/fr.json";
import type { Language } from "@/lib/supabase/database.types";

export type Dictionary = typeof en;
export type ErrorKey = keyof Dictionary["errors"];

const fr: Dictionary = frJson;

export const LANGUAGES: readonly Language[] = ["en", "fr"];
export const LANGUAGE_COOKIE = "lang";

export function getDictionary(lang: Language = "en"): Dictionary {
  return lang === "fr" ? fr : en;
}

export function isLanguage(value: unknown): value is Language {
  return value === "en" || value === "fr";
}

export function readLanguageCookie(): Language {
  if (typeof document === "undefined") return "en";
  const match = document.cookie.match(new RegExp(`(?:^|; )${LANGUAGE_COOKIE}=(en|fr)`));
  return (match?.[1] as Language | undefined) ?? "en";
}

export function writeLanguageCookie(lang: Language) {
  document.cookie = `${LANGUAGE_COOKIE}=${lang}; path=/; max-age=31536000; samesite=lax`;
}

export function localeFor(lang: Language): string {
  return lang === "fr" ? "fr-FR" : "en-GB";
}

export function format(text: string, values: Record<string, string | number>): string {
  return text.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? `{${key}}`));
}
