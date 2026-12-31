import "server-only";

import { readFile } from "node:fs/promises";
import path from "node:path";
import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import type { AnswerDoc } from "@/lib/content";
import { formatDateTime, formatTime, isoDay } from "@/lib/format";
import { format, getDictionary, localeFor } from "@/lib/i18n";
import type { EventRow, Language, SubmitType } from "@/lib/supabase/database.types";

export type PdfInput = {
  language: Language;
  schoolName: string;
  examTitle: string;
  studentName: string;
  className: string;
  studentEmail: string;
  startedAt: string | null;
  submittedAt: string;
  durationMinutes: number;
  extraMinutes: number;
  wordCount: number;
  submitType: SubmitType;
  answer: AnswerDoc;
  events: Pick<EventRow, "created_at" | "type" | "reason">[];
};

const PAGE_W = 595.28;
const PAGE_H = 841.89;
const MARGIN_X = 56;
const MARGIN_TOP = 56;
const MARGIN_BOTTOM = 64;
const CONTENT_W = PAGE_W - MARGIN_X * 2;

const BODY_SIZE = 11.5;
const BODY_LINE = BODY_SIZE * 1.5;
const TAB_WIDTH = 28;

const INK = rgb(0.1, 0.12, 0.16);
const MUTED = rgb(0.42, 0.45, 0.5);
const RULE = rgb(0.85, 0.87, 0.9);

type Fonts = { regular: PDFFont; bold: PDFFont; italic: PDFFont; boldItalic: PDFFont };

const FONT_DIR = path.join(process.cwd(), "lib", "submission", "fonts");
let fontFiles: Promise<Record<keyof Fonts, Uint8Array>> | null = null;

function loadFontFiles() {
  fontFiles ??= (async () => {
    const [regular, bold, italic, boldItalic] = await Promise.all(
      ["NotoSans-Regular.ttf", "NotoSans-Bold.ttf", "NotoSans-Italic.ttf", "NotoSans-BoldItalic.ttf"].map((f) =>
        readFile(path.join(FONT_DIR, f)),
      ),
    );
    return { regular, bold, italic, boldItalic };
  })();
  return fontFiles;
}

class Writer {
  pages: PDFPage[] = [];
  page!: PDFPage;
  y = 0;

  constructor(private doc: PDFDocument) {
    this.newPage();
  }

  newPage() {
    this.page = this.doc.addPage([PAGE_W, PAGE_H]);
    this.pages.push(this.page);
    this.y = PAGE_H - MARGIN_TOP;
  }

  ensure(height: number) {
    if (this.y - height < MARGIN_BOTTOM) this.newPage();
  }

  line(parts: { text: string; font: PDFFont; x: number }[], size: number, lineHeight: number, color = INK) {
    this.ensure(lineHeight);
    const baseline = this.y - size;
    for (const p of parts) {
      if (p.text) this.page.drawText(p.text, { x: MARGIN_X + p.x, y: baseline, size, font: p.font, color });
    }
    this.y -= lineHeight;
  }

  gap(height: number) {
    this.y -= height;
  }

  rule() {
    this.ensure(8);
    this.page.drawLine({
      start: { x: MARGIN_X, y: this.y },
      end: { x: PAGE_W - MARGIN_X, y: this.y },
      thickness: 0.75,
      color: RULE,
    });
    this.y -= 8;
  }
}

type Run = { text: string; font: PDFFont };
type Piece = { kind: "word" | "space" | "tab"; text: string; font: PDFFont };
type Placed = { text: string; font: PDFFont; x: number };

function clean(text: string) {
  return text.replace(/[\u0000-\u0008\u000a-\u001f\u007f]/g, "");
}

function toPieces(runs: Run[]): Piece[] {
  const pieces: Piece[] = [];
  for (const run of runs) {
    for (const part of clean(run.text).split(/(\t|[  ]+)/)) {
      if (!part) continue;
      const kind = part === "\t" ? "tab" : /^[  ]+$/.test(part) ? "space" : "word";
      pieces.push({ kind, text: part, font: run.font });
    }
  }
  return pieces;
}

function layoutLines(runs: Run[], size: number, maxWidth: number): Placed[][] {
  const width = (p: { text: string; font: PDFFont }) => p.font.widthOfTextAtSize(p.text, size);
  const pieces = toPieces(runs);
  const lines: Placed[][] = [];
  let line: Placed[] = [];
  let x = 0;

  const breakLine = () => {
    while (line.length && /^[  ]+$/.test(line[line.length - 1].text)) line.pop();
    lines.push(line);
    line = [];
    x = 0;
  };

  for (let i = 0; i < pieces.length; i++) {
    const piece = pieces[i];

    if (piece.kind === "tab") {
      const next = (Math.floor(x / TAB_WIDTH) + 1) * TAB_WIDTH;
      if (next > maxWidth) breakLine();
      else x = next;
      continue;
    }
    if (piece.kind === "space") {
      if (line.length === 0 && lines.length > 0) continue;
      line.push({ text: piece.text, font: piece.font, x });
      x += width(piece);
      continue;
    }

    const group: Piece[] = [piece];
    while (pieces[i + 1]?.kind === "word") group.push(pieces[++i]);
    const groupWidth = group.reduce((sum, p) => sum + width(p), 0);

    if (x + groupWidth > maxWidth && line.length > 0) breakLine();

    if (groupWidth <= maxWidth) {
      for (const p of group) {
        line.push({ text: p.text, font: p.font, x });
        x += width(p);
      }
    } else {
      for (const p of group) {
        for (const ch of p.text) {
          const w = width({ text: ch, font: p.font });
          if (x + w > maxWidth && line.length > 0) breakLine();
          line.push({ text: ch, font: p.font, x });
          x += w;
        }
      }
    }
  }
  if (line.length || lines.length === 0) breakLine();
  return lines;
}

function paragraph(w: Writer, runs: Run[], size: number, lineHeight: number, color = INK, indent = 0) {
  for (const line of layoutLines(runs, size, CONTENT_W - indent)) {
    w.line(
      line.map((p) => ({ ...p, x: p.x + indent })),
      size,
      lineHeight,
      color,
    );
  }
}

export async function buildPdf(input: PdfInput): Promise<Uint8Array> {
  const t = getDictionary(input.language).pdf;
  const locale = localeFor(input.language);

  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const files = await loadFontFiles();
  const marks = input.answer.content.flatMap((p) => p.content ?? []).map((r) => r.marks?.map((m) => m.type) ?? []);
  const hasText = input.answer.content.some((p) => p.content?.some((r) => r.text.trim()));
  const usesItalic = !hasText || marks.some((m) => m.includes("italic") && !m.includes("bold"));
  const usesBoldItalic = marks.some((m) => m.includes("italic") && m.includes("bold"));
  const regular = await doc.embedFont(files.regular, { subset: false });
  const bold = await doc.embedFont(files.bold, { subset: false });
  const fonts: Fonts = {
    regular,
    bold,
    italic: usesItalic ? await doc.embedFont(files.italic, { subset: false }) : regular,
    boldItalic: usesBoldItalic ? await doc.embedFont(files.boldItalic, { subset: false }) : bold,
  };
  doc.setTitle(`${input.examTitle} — ${input.studentName}`);
  doc.setAuthor(input.studentName);
  doc.setCreator("ExamType");
  doc.setProducer("ExamType");

  const w = new Writer(doc);

  if (input.schoolName) {
    paragraph(w, [{ text: input.schoolName.toUpperCase(), font: fonts.bold }], 9, 14, MUTED);
  }
  paragraph(w, [{ text: input.examTitle, font: fonts.bold }], 18, 24);
  w.gap(4);
  keyValues(w, fonts, [
    [t.student, input.studentName],
    [t.className, input.className],
    [t.email, input.studentEmail],
  ]);
  w.gap(6);
  w.rule();

  const total = input.durationMinutes + input.extraMinutes;
  keyValues(w, fonts, [
    [t.startedAt, input.startedAt ? formatDateTime(input.startedAt, locale) : "—"],
    [t.submittedAt, formatDateTime(input.submittedAt, locale)],
    [
      t.duration,
      input.extraMinutes > 0
        ? format(t.durationWithExtra, { total, base: input.durationMinutes, extra: input.extraMinutes })
        : format(t.durationValue, { total }),
    ],
    [t.words, String(input.wordCount)],
    [t.submitType, t.submitTypes[input.submitType]],
  ]);
  w.gap(4);
  w.rule();
  w.gap(6);

  paragraph(w, [{ text: t.answer, font: fonts.bold }], 12, 20);
  w.gap(4);
  if (!hasText) {
    paragraph(w, [{ text: t.noAnswer, font: fonts.italic }], BODY_SIZE, BODY_LINE, MUTED);
  } else {
    for (const p of input.answer.content) {
      const runs: Run[] = (p.content ?? []).map((r) => {
        const bold = r.marks?.some((m) => m.type === "bold");
        const italic = r.marks?.some((m) => m.type === "italic");
        const font = bold && italic ? fonts.boldItalic : bold ? fonts.bold : italic ? fonts.italic : fonts.regular;
        return { text: r.text, font };
      });
      if (runs.length === 0) w.line([], BODY_SIZE, BODY_LINE);
      else paragraph(w, runs, BODY_SIZE, BODY_LINE);
      w.gap(BODY_SIZE * 0.5);
    }
  }

  w.newPage();
  paragraph(w, [{ text: t.integrityTitle, font: fonts.bold }], 14, 22);
  const leaves = input.events.filter((e) => e.type === "locked").length;
  paragraph(
    w,
    [{ text: leaves === 0 ? t.noLeaves : format(t.leaves, { n: leaves }), font: leaves ? fonts.bold : fonts.regular }],
    BODY_SIZE,
    BODY_LINE,
  );
  w.gap(8);
  eventTable(w, fonts, input.events, t, locale);

  w.pages.forEach((page, i) => {
    const text = format(t.footer, { x: i + 1, y: w.pages.length });
    const size = 8.5;
    const textWidth = fonts.regular.widthOfTextAtSize(text, size);
    page.drawText(text, { x: (PAGE_W - textWidth) / 2, y: 30, size, font: fonts.regular, color: MUTED });
  });

  return doc.save();
}

function keyValues(w: Writer, fonts: Fonts, rows: [string, string][]) {
  const size = 10.5;
  const labelWidth = 120;
  for (const [label, value] of rows) {
    const lines = layoutLines([{ text: value, font: fonts.regular }], size, CONTENT_W - labelWidth);
    lines.forEach((line, i) => {
      w.line(
        [
          ...(i === 0 ? [{ text: label, font: fonts.bold, x: 0 }] : []),
          ...line.map((p) => ({ ...p, x: p.x + labelWidth })),
        ],
        size,
        size * 1.55,
      );
    });
  }
}

function eventTable(
  w: Writer,
  fonts: Fonts,
  events: PdfInput["events"],
  t: ReturnType<typeof getDictionary>["pdf"],
  locale: string,
) {
  const size = 9.5;
  const lh = size * 1.5;
  const cols = [0, 70, 270];
  const widths = [65, 195, CONTENT_W - 270];

  const row = (cells: string[], font: PDFFont, color = INK) => {
    const cellLines = cells.map((text, i) => layoutLines([{ text, font }], size, widths[i]));
    const height = Math.max(...cellLines.map((l) => l.length));
    w.ensure(height * lh);
    for (let n = 0; n < height; n++) {
      w.line(
        cellLines.flatMap((lines, i) => (lines[n] ?? []).map((p) => ({ ...p, x: p.x + cols[i] }))),
        size,
        lh,
        color,
      );
    }
    w.gap(2);
  };

  row([t.colTime, t.colEvent, t.colDetails], fonts.bold, MUTED);
  w.rule();
  for (const e of events) {
    const isLeave = e.type === "locked" || e.type === "rejoined";
    row(
      [formatTime(e.created_at, locale), t.events[e.type] ?? e.type, describeReason(e, t)],
      isLeave ? fonts.bold : fonts.regular,
      isLeave ? rgb(0.6, 0.1, 0.1) : INK,
    );
  }
}

function describeReason(e: PdfInput["events"][number], t: ReturnType<typeof getDictionary>["pdf"]): string {
  if (!e.reason) return "";
  if (e.type === "locked") {
    return e.reason
      .split(",")
      .map((r) => t.reasons[r.trim() as keyof typeof t.reasons] ?? r.trim())
      .join(", ");
  }
  if (e.type === "submitted") return t.submitTypes[e.reason as SubmitType] ?? e.reason;
  return e.reason;
}

export function pdfFileName(examTitle: string, className: string, studentName: string, submittedAt: string) {
  const safe = (s: string) =>
    s
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/œ/g, "oe")
      .replace(/Œ/g, "OE")
      .replace(/[^A-Za-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "x";
  return `${safe(examTitle)}_${safe(className)}_${safe(studentName)}_${isoDay(submittedAt)}.pdf`;
}
