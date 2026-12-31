export type MarkType = "bold" | "italic";
export type TextNode = { type: "text"; text: string; marks?: { type: MarkType }[] };
export type ParagraphNode = { type: "paragraph"; content?: TextNode[] };
export type AnswerDoc = { type: "doc"; content: ParagraphNode[] };

export const EMPTY_DOC: AnswerDoc = { type: "doc", content: [{ type: "paragraph" }] };

const MAX_PARAGRAPHS = 5_000;
const MAX_CHARS = 300_000;

export function sanitizeDoc(input: unknown): AnswerDoc {
  const doc: AnswerDoc = { type: "doc", content: [] };
  if (!isObject(input) || input.type !== "doc" || !Array.isArray(input.content)) {
    return structuredClone(EMPTY_DOC);
  }

  let chars = 0;
  for (const block of input.content.slice(0, MAX_PARAGRAPHS)) {
    if (!isObject(block) || block.type !== "paragraph") continue;
    const paragraph: ParagraphNode = { type: "paragraph" };
    const children: TextNode[] = [];

    for (const inline of Array.isArray(block.content) ? block.content : []) {
      if (!isObject(inline) || inline.type !== "text" || typeof inline.text !== "string") continue;
      if (inline.text.length === 0 || chars >= MAX_CHARS) continue;
      const text = inline.text.slice(0, MAX_CHARS - chars);
      chars += text.length;

      const marks = (Array.isArray(inline.marks) ? inline.marks : [])
        .map((m) => (isObject(m) ? m.type : null))
        .filter((t): t is MarkType => t === "bold" || t === "italic");
      const node: TextNode = { type: "text", text };
      const unique = [...new Set(marks)].map((type) => ({ type }));
      if (unique.length) node.marks = unique;
      children.push(node);
    }

    if (children.length) paragraph.content = children;
    doc.content.push(paragraph);
  }

  if (doc.content.length === 0) doc.content.push({ type: "paragraph" });
  return doc;
}

export function docToParagraphs(doc: AnswerDoc): string[] {
  return doc.content.map((p) => (p.content ?? []).map((t) => t.text).join(""));
}

export function countWords(doc: AnswerDoc): number {
  let count = 0;
  for (const paragraph of docToParagraphs(doc)) {
    for (const token of paragraph.split(/\s+/)) {
      if (/[\p{L}\p{N}]/u.test(token)) count++;
    }
  }
  return count;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
