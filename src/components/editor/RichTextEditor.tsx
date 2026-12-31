import { NodeSelection } from "@tiptap/pm/state";
import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import { useEffect, useState } from "react";
import { Button } from "../Button";
import { Switch } from "../Switch";
import { Tag } from "../Tag";
import { EditorToolbar } from "./EditorToolbar";
import { letterExtensions } from "./extensions";
import { FactForm } from "./FactForm";
import { isFact, type LetterFact, missingFactIds, updateFacts } from "./fact-node";
import { plainText } from "./letter-text";

export interface Letter {
  html: string;
  /** What a contact form or a plain email gets. */
  plainText: string;
}

interface RichTextEditorProps {
  label: string;
  /** HTML. A fact stands in it as `<span data-fact="rent"></span>`. Later changes to this prop are ignored. */
  initialHtml: string;
  facts: readonly LetterFact[];
  onFactChange: (id: string, value: string | null) => void;
  /** Counted on the plain text, because that is what a contact form counts. */
  mostCharacters: number;
  placeholder?: string;
  approveLabel?: string;
  onApprove: (letter: Letter) => void;
}

const formatCount = (value: number) => value.toLocaleString("en-US");

/** Writes a letter to a manager. It can be approved only when no fact is missing and it fits their form. */
export function RichTextEditor({
  label,
  initialHtml,
  facts,
  onFactChange,
  mostCharacters,
  placeholder = "Write to the manager",
  approveLabel = "Approve the letter",
  onApprove,
}: RichTextEditorProps) {
  const [openFactId, setOpenFactId] = useState<string | null>(null);
  const [isLinkOpen, setIsLinkOpen] = useState(false);
  const [isPlain, setIsPlain] = useState(false);
  const [extensions] = useState(() => letterExtensions(placeholder));

  const editor = useEditor({
    // The server has no page to draw the editor on.
    immediatelyRender: false,
    extensions,
    content: initialHtml,
    onBeforeCreate: ({ editor: created }) => {
      created.storage.fact.facts = facts;
    },
    editorProps: {
      attributes: { role: "textbox", "aria-multiline": "true", "aria-label": label },
      handleKeyDown: (view, event) => {
        const isLinkKey = (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k";
        if (isLinkKey) setIsLinkOpen(true);
        const { selection } = view.state;
        const selectedNode = selection instanceof NodeSelection ? selection.node : null;
        const isFactKey = event.key === "Enter" && isFact(selectedNode);
        if (isFactKey) setOpenFactId(String(selectedNode?.attrs.id));
        return isLinkKey || isFactKey;
      },
      handleClickOn: (_view, _position, node) => {
        if (isFact(node)) setOpenFactId(String(node.attrs.id));
        return false;
      },
    },
  });

  useEffect(() => {
    if (editor) updateFacts(editor, facts);
  }, [editor, facts]);

  const status = useEditorState({
    editor,
    selector: ({ editor: current }) =>
      current && {
        plainText: plainText(current.state.doc),
        missingIds: missingFactIds(current.state.doc),
        isFocused: current.isFocused,
      },
  });
  if (!editor || !status) return <p className="ed ed-waiting soft">Opening the editor</p>;

  const openFact = facts.find((fact) => fact.id === openFactId);
  const closeFact = () => {
    setOpenFactId(null);
    editor.commands.focus();
  };
  const fillIn = (id: string) => {
    // The keyboard goes back to the letter afterwards, which the plain text hides.
    setIsPlain(false);
    setOpenFactId(id);
  };
  const isTooLong = status.plainText.length > mostCharacters;
  const isBlank = status.plainText.trim() === "";
  const [firstMissing] = status.missingIds;
  const missingCount = status.missingIds.length;
  let frameClass = "ed";
  if (isTooLong) frameClass += " bad";
  else if (status.isFocused) frameClass += " live";

  return (
    <>
      <div className={frameClass}>
        <EditorToolbar
          editor={editor}
          facts={facts}
          isOff={isPlain}
          isLinkOpen={isLinkOpen}
          onLinkOpenChange={setIsLinkOpen}
        />
        <EditorContent editor={editor} className="prose" hidden={isPlain} />
        {isPlain && (
          <section className="prose plain" aria-label="Plain text">
            {status.plainText}
          </section>
        )}
        {openFact && (
          <FactForm
            key={openFact.id}
            fact={openFact}
            onCancel={closeFact}
            onSave={(value) => {
              onFactChange(openFact.id, value);
              closeFact();
            }}
          />
        )}
        <div className="ed-foot">
          <span className="num">
            {formatCount(status.plainText.length)} of {formatCount(mostCharacters)} characters
          </span>
          <Switch
            label="Show as plain text"
            isOn={isPlain}
            onChange={(nextIsPlain) => {
              setIsPlain(nextIsPlain);
              setOpenFactId(null);
              setIsLinkOpen(false);
            }}
          />
        </div>
      </div>
      <div className="ed-actions">
        <Button
          kind="main"
          icon="check"
          disabled={missingCount > 0 || isTooLong || isBlank}
          onClick={() => onApprove({ html: editor.getHTML(), plainText: status.plainText })}
        >
          {approveLabel}
        </Button>
        {firstMissing !== undefined && (
          <Button kind="text" icon="warn" className="warn" onClick={() => fillIn(firstMissing)}>
            {missingCount} {missingCount === 1 ? "fact" : "facts"} to fill in
          </Button>
        )}
        <span role="status">{isTooLong && <Tag kind="error">Too long for their form</Tag>}</span>
      </div>
    </>
  );
}
