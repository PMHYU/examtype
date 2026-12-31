import "server-only";

import { randomInt } from "node:crypto";

export function generateExamCode(title: string): string {
  const firstWord = title
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .split(/[^A-Z]+/)
    .find((word) => word.length >= 2);

  const prefix = firstWord ? firstWord.slice(0, 4) : "EXAM";
  const digits = randomInt(1000, 10000);
  return `${prefix}-${digits}`;
}

export function normaliseExamCode(input: string): string {
  return input.trim().toUpperCase().replace(/\s+/g, "");
}
