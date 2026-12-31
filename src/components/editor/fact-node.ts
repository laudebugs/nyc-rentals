import { type Editor, mergeAttributes, Node } from "@tiptap/core";
import type { Node as DocumentNode } from "@tiptap/pm/model";
import { Plugin } from "@tiptap/pm/state";

/** Something the app knows about the home or the renter, such as the rent. */
export interface LetterFact {
  id: string;
  label: string;
  /** Null until someone fills it in. A letter cannot be approved before that. */
  value: string | null;
}

declare module "@tiptap/core" {
  interface Storage {
    fact: { facts: readonly LetterFact[] };
  }
}

const FACT = "fact";
const emptyText = (label: string) => `[${label.toLowerCase()}]`;
/** The value, or the name in brackets while there is none. */
export const factText = (node: DocumentNode) => String(node.attrs.value ?? emptyText(String(node.attrs.label)));

export const isFact = (node: DocumentNode | null | undefined) => node?.type.name === FACT;

/**
 * A fact kept as one piece in the text: it moves and deletes whole, and never gets a typing mistake.
 * The words always come from the app. Whatever pasted text or Undo brings back is corrected at once.
 */
export const FactNode = Node.create<Record<string, never>, { facts: readonly LetterFact[] }>({
  name: FACT,
  group: "inline",
  inline: true,
  atom: true,

  addStorage: () => ({ facts: [] }),

  addAttributes() {
    return {
      id: {
        default: "",
        parseHTML: (element) => element.dataset.fact,
        renderHTML: (attributes) => ({ "data-fact": attributes.id }),
      },
      value: { default: null, parseHTML: () => null, renderHTML: () => ({}) },
      label: { default: "", parseHTML: () => "", renderHTML: () => ({}) },
    };
  },

  parseHTML: () => [{ tag: "span[data-fact]" }],
  renderHTML: ({ node, HTMLAttributes }) => [
    "span",
    mergeAttributes(HTMLAttributes, { class: node.attrs.value ? "fact" : "fact unset" }),
    factText(node),
  ],
  renderText: ({ node }) => factText(node),

  addProseMirrorPlugins() {
    const { storage } = this;
    return [
      new Plugin({
        appendTransaction: (_transactions, _oldState, state) => {
          const { tr } = state;
          const unknown: { from: number; to: number }[] = [];
          state.doc.descendants((node, position) => {
            if (!isFact(node)) return;
            const fact = storage.facts.find((known) => known.id === node.attrs.id);
            if (!fact) {
              unknown.push({ from: position, to: position + node.nodeSize });
            } else if (fact.value !== node.attrs.value || fact.label !== node.attrs.label) {
              tr.setNodeMarkup(position, undefined, { id: fact.id, value: fact.value, label: fact.label }, node.marks);
            }
          });
          // From the end, so the positions before each one stay right.
          for (const { from, to } of unknown.reverse()) tr.delete(from, to);
          return tr.docChanged ? tr.setMeta("addToHistory", false) : null;
        },
      }),
    ];
  },
});

/** Gives the letter the app's current facts, which rewrites each one where it stands. */
export function updateFacts(editor: Editor, facts: readonly LetterFact[]): void {
  editor.storage.fact.facts = facts;
  // Any transaction makes the plugin above compare the letter with the facts.
  editor.view.dispatch(editor.state.tr.setMeta("addToHistory", false));
}

export function missingFactIds(document: DocumentNode): string[] {
  const ids: string[] = [];
  document.descendants((node) => {
    if (isFact(node) && !node.attrs.value) ids.push(String(node.attrs.id));
  });
  return [...new Set(ids)];
}
