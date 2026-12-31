import { EditorContent, useEditor } from "@tiptap/react";
import { useState } from "react";
import { formatDay } from "../../lib/days";
import { letterExtensions } from "./extensions";
import type { LetterFact } from "./fact-node";

interface SentLetterProps {
  html: string;
  /** The facts as they were on the day the letter went out. Keep them the same object between renders. */
  facts: readonly LetterFact[];
  sentOn: string;
}

/** A letter that went out. It can be read and no longer changed. */
export function SentLetter({ html, facts, sentOn }: SentLetterProps) {
  const [extensions] = useState(() => letterExtensions(""));
  const editor = useEditor(
    {
      immediatelyRender: false,
      editable: false,
      extensions,
      content: html,
      onBeforeCreate: ({ editor: created }) => {
        created.storage.fact.facts = facts;
      },
      // The first transaction fills in the facts.
      onCreate: ({ editor: created }) => created.view.dispatch(created.state.tr),
      editorProps: { attributes: { role: "document", "aria-label": "The letter as sent" } },
    },
    // Tiptap reads the content once, so another letter needs another editor.
    [html, facts],
  );
  return (
    <div className="ed off">
      <EditorContent editor={editor} className="prose" />
      <div className="ed-foot">Sent {formatDay(sentOn)}</div>
    </div>
  );
}
