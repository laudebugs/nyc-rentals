import { type Editor, useEditorState } from "@tiptap/react";
import { type KeyboardEvent, useState } from "react";
import type { IconName } from "../Icon";
import { IconButton } from "../IconButton";
import { Select } from "../Select";
import type { LetterFact } from "./fact-node";
import { LinkTool } from "./LinkTool";
import type { ToolProps } from "./tool-props";

interface ToggleTool {
  id: string;
  label: string;
  icon: IconName;
  shortcut?: string;
  toggle: (editor: Editor) => void;
}

const TEXT_STYLE_TOOLS: ToggleTool[] = [
  {
    id: "bold",
    label: "Bold",
    icon: "bold",
    shortcut: "Cmd B",
    toggle: (editor) => editor.chain().focus().toggleBold().run(),
  },
  {
    id: "italic",
    label: "Italic",
    icon: "italic",
    shortcut: "Cmd I",
    toggle: (editor) => editor.chain().focus().toggleItalic().run(),
  },
  {
    id: "underline",
    label: "Underline",
    icon: "underline",
    shortcut: "Cmd U",
    toggle: (editor) => editor.chain().focus().toggleUnderline().run(),
  },
  {
    id: "strike",
    label: "Strike out",
    icon: "strike",
    toggle: (editor) => editor.chain().focus().toggleStrike().run(),
  },
];
const LIST_AND_QUOTE_TOOLS: ToggleTool[] = [
  {
    id: "bulletList",
    label: "Bulleted list",
    icon: "bullets",
    toggle: (editor) => editor.chain().focus().toggleBulletList().run(),
  },
  {
    id: "orderedList",
    label: "Numbered list",
    icon: "numbers",
    toggle: (editor) => editor.chain().focus().toggleOrderedList().run(),
  },
  {
    id: "blockquote",
    label: "Quote",
    icon: "quote",
    toggle: (editor) => editor.chain().focus().toggleBlockquote().run(),
  },
];
const PARAGRAPH_KINDS = [
  { value: "text", label: "Text" },
  { value: "heading", label: "Heading" },
  { value: "small-heading", label: "Small heading" },
] as const;
type ParagraphKind = (typeof PARAGRAPH_KINDS)[number]["value"];

function setParagraphKind(editor: Editor, kind: ParagraphKind) {
  const chain = editor.chain().focus();
  if (kind === "text") chain.setParagraph().run();
  else chain.setHeading({ level: kind === "heading" ? 2 : 3 }).run();
}

function currentParagraphKind(editor: Editor): ParagraphKind {
  if (editor.isActive("heading", { level: 2 })) return "heading";
  return editor.isActive("heading", { level: 3 }) ? "small-heading" : "text";
}

const STEP_BY_KEY: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1 };
const FIRST_TOOL = "block";

interface EditorToolbarProps {
  editor: Editor;
  facts: readonly LetterFact[];
  /** Off while the letter shows as plain text. */
  isOff: boolean;
  isLinkOpen: boolean;
  onLinkOpenChange: (isOpen: boolean) => void;
}

/** One Tab stop for all the tools; the left and right arrows move between them. */
export function EditorToolbar({ editor, facts, isOff, isLinkOpen, onLinkOpenChange }: EditorToolbarProps) {
  const [lastTool, setLastTool] = useState(FIRST_TOOL);
  const state = useEditorState({
    editor,
    selector: ({ editor: current }) => ({
      paragraphKind: currentParagraphKind(current),
      active: [...TEXT_STYLE_TOOLS, ...LIST_AND_QUOTE_TOOLS, { id: "link" }]
        .map(({ id }) => id)
        .filter((id) => current.isActive(id)),
      canUndo: current.can().undo(),
      canRedo: current.can().redo(),
    }),
  });
  // A tool that has just switched itself off cannot hold the Tab stop.
  const isLastToolOff = (lastTool === "undo" && !state.canUndo) || (lastTool === "redo" && !state.canRedo);
  const tabStop = isLastToolOff ? FIRST_TOOL : lastTool;
  const toolProps = (id: string, disabled = isOff): ToolProps => ({
    "data-tool": id,
    tabIndex: id === tabStop ? 0 : -1,
    disabled,
  });

  const moveByKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = STEP_BY_KEY[event.key];
    const tool = event.target instanceof HTMLElement ? event.target.dataset.tool : undefined;
    if (!step || !tool) return;
    event.preventDefault();
    const tools = [...event.currentTarget.querySelectorAll<HTMLElement>("[data-tool]:not([disabled])")];
    const from = tools.findIndex((candidate) => candidate.dataset.tool === tool);
    const next = tools[(from + step + tools.length) % tools.length];
    setLastTool(next?.dataset.tool ?? FIRST_TOOL);
    next?.focus();
  };

  const markButton = ({ id, label, icon, shortcut, toggle }: ToggleTool) => (
    <IconButton
      key={id}
      kind="quiet"
      label={label}
      icon={icon}
      shortcut={shortcut}
      aria-pressed={state.active.includes(id)}
      onClick={() => toggle(editor)}
      {...toolProps(id)}
    />
  );
  const addFact = (id: string) =>
    editor
      .chain()
      .focus()
      .insertContent([
        { type: "fact", attrs: { id } },
        { type: "text", text: " " },
      ])
      .run();

  return (
    <div
      className="ed-bar"
      role="toolbar"
      aria-label="Writing tools"
      onKeyDown={moveByKey}
      // The letter keeps the keyboard through a click on a tool, or it would lose the letters typed right after.
      onMouseDown={(event) => {
        if (event.target instanceof Element && event.target.closest("[data-tool]")) event.preventDefault();
      }}
    >
      <Select
        label="Kind of paragraph"
        choices={PARAGRAPH_KINDS}
        value={state.paragraphKind}
        onChange={(kind) => setParagraphKind(editor, kind)}
        buttonClass="btn quiet"
        buttonProps={toolProps("block")}
        listMinWidth={190}
      />
      <span className="sep" />
      {TEXT_STYLE_TOOLS.map(markButton)}
      <span className="sep" />
      {LIST_AND_QUOTE_TOOLS.map(markButton)}
      <LinkTool
        editor={editor}
        isLink={state.active.includes("link")}
        isOpen={isLinkOpen}
        onOpenChange={onLinkOpenChange}
        toolProps={toolProps("link")}
      />
      <span className="sep" />
      <Select
        label="Facts"
        choices={facts.map((fact) => ({ value: fact.id, label: fact.label, note: fact.value ?? "Not set" }))}
        value={null}
        emptyText="Add a fact"
        onChange={addFact}
        icon="fact"
        buttonClass="btn quiet"
        buttonProps={toolProps("facts")}
        listMinWidth={300}
      />
      <span className="sep" />
      <IconButton
        kind="quiet"
        label="Undo"
        icon="undo"
        shortcut="Cmd Z"
        onClick={() => editor.chain().focus().undo().run()}
        {...toolProps("undo", isOff || !state.canUndo)}
      />
      <IconButton
        kind="quiet"
        label="Redo"
        icon="redo"
        onClick={() => editor.chain().focus().redo().run()}
        {...toolProps("redo", isOff || !state.canRedo)}
      />
    </div>
  );
}
