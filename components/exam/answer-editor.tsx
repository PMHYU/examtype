"use client";

import { Extension } from "@tiptap/core";
import Bold from "@tiptap/extension-bold";
import Document from "@tiptap/extension-document";
import Italic from "@tiptap/extension-italic";
import Paragraph from "@tiptap/extension-paragraph";
import Text from "@tiptap/extension-text";
import { UndoRedo } from "@tiptap/extensions";
import { EditorContent, useEditor, useEditorState, type Editor } from "@tiptap/react";
import type { AnswerDoc } from "@/lib/content";
import { isSyncCodeCandidate } from "@/lib/sync-code";

const TabKey = Extension.create({
  name: "tabKey",
  addKeyboardShortcuts() {
    return {
      Tab: () => this.editor.commands.command(({ tr }) => {
        tr.insertText("\t");
        return true;
      }),
      "Shift-Tab": () => true,
    };
  },
});

const EXTENSIONS = [Document, Paragraph, Text, Bold, Italic, UndoRedo, TabKey];

export function useAnswerEditor({
  initialContent,
  editable,
  label,
  onChange,
  onPasteBlocked,
  onSyncCode,
  onSyncOff,
  isSyncMode,
}: {
  initialContent: AnswerDoc | null;
  editable: boolean;
  label: string;
  onChange: (doc: AnswerDoc) => void;
  onPasteBlocked: () => void;
  onSyncCode?: (line: string, view: Editor["view"]) => void;
  onSyncOff?: () => void;
  isSyncMode?: () => boolean;
}) {
  return useEditor({
    extensions: EXTENSIONS,
    content: initialContent ?? undefined,
    editable,
    immediatelyRender: false,
    editorProps: {
      attributes: {
        spellcheck: "false",
        autocorrect: "off",
        autocapitalize: "off",
        autocomplete: "off",
        "data-gramm": "false",
        "data-gramm_editor": "false",
        "data-enable-grammarly": "false",
        translate: "no",
        role: "textbox",
        "aria-multiline": "true",
        "aria-label": label,
        class: "answer-editor",
      },
      handleKeyDown: (view, event) => {
        if (event.key === "Enter") {
          const { $from } = view.state.selection;
          const line = $from.parent.textContent.trim();
          const runCommand = (fn?: () => void) => {
            view.dispatch(view.state.tr.delete($from.start(), $from.end()));
            fn?.();
            return true;
          };
          if (isSyncCodeCandidate(line)) onSyncCode?.(line, view);
          if (line === "-off" && isSyncMode?.()) return runCommand(onSyncOff);
        }
        return false;
      },
      handlePaste: () => {
        onPasteBlocked();
        return true;
      },
      handleDrop: () => {
        onPasteBlocked();
        return true;
      },
    },
    onUpdate: ({ editor }) => onChange(editor.getJSON() as AnswerDoc),
  });
}

/** Takes a typed command line back out of the answer, and out of undo history. */
export function removeLine(view: Editor["view"], line: string) {
  const { state } = view;
  let from = -1;
  let to = -1;
  state.doc.descendants((node, pos) => {
    if (from < 0 && node.isTextblock && node.textContent.trim() === line) {
      const only = state.doc.childCount === 1;
      from = only ? pos + 1 : pos;
      to = only ? pos + node.nodeSize - 1 : pos + node.nodeSize;
    }
    return from < 0;
  });
  if (from >= 0) view.dispatch(state.tr.delete(from, to).setMeta("addToHistory", false));
}

export function FormatButtons({
  editor,
  labels,
}: {
  editor: Editor | null;
  labels: { bold: string; italic: string };
}) {
  const active = useEditorState({
    editor,
    selector: ({ editor }) => ({
      bold: editor?.isActive("bold") ?? false,
      italic: editor?.isActive("italic") ?? false,
      editable: editor?.isEditable ?? false,
    }),
  });

  const button = (on: boolean) =>
    `h-9 w-9 rounded border text-base ${on ? "border-slate-800 bg-slate-800 text-white" : "border-slate-300 bg-white text-slate-800 hover:bg-slate-100"} disabled:opacity-40`;

  return (
    <div className="flex gap-1">
      <button
        type="button"
        title={labels.bold}
        aria-label={labels.bold}
        aria-pressed={active?.bold}
        disabled={!active?.editable}
        className={`${button(!!active?.bold)} font-bold`}
        onMouseDown={(e) => {
          e.preventDefault();
          editor?.chain().focus().toggleBold().run();
        }}
      >
        B
      </button>
      <button
        type="button"
        title={labels.italic}
        aria-label={labels.italic}
        aria-pressed={active?.italic}
        disabled={!active?.editable}
        className={`${button(!!active?.italic)} font-serif italic`}
        onMouseDown={(e) => {
          e.preventDefault();
          editor?.chain().focus().toggleItalic().run();
        }}
      >
        I
      </button>
    </div>
  );
}

export { EditorContent };
