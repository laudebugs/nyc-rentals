import { useRef } from "react";
import { Button } from "./Button";
import { focusAfterRedraw } from "./focus-after-redraw";
import { Tag } from "./Tag";

interface LetterCardProps {
  /** Such as "Letter 1 of 2, by their form". */
  kicker: string;
  home: string;
  preview: string;
  isApproved: boolean;
  onApprove: () => void;
  onEdit: () => void;
  /** Takes the approval back while the letter still waits. */
  onUndo: () => void;
}

/** A letter that goes out only after the person approves it. */
export function LetterCard({ kicker, home, preview, isApproved, onApprove, onEdit, onUndo }: LetterCardProps) {
  const actionsRef = useRef<HTMLDivElement>(null);
  // Never the button that sends: a second press by mistake must not approve the letter again.
  const focusLastButton = () =>
    focusAfterRedraw(() => [...(actionsRef.current?.querySelectorAll("button") ?? [])].at(-1));
  return (
    <article className="card letter">
      <p className="note">{kicker}</p>
      <h3>{home}</h3>
      <p>{preview}</p>
      <div className="actions" ref={actionsRef} aria-live="polite">
        {isApproved ? (
          <>
            <Tag kind="ok">Approved. It goes out in a minute.</Tag>
            <Button
              key="undo"
              kind="text"
              onClick={() => {
                onUndo();
                focusLastButton();
              }}
            >
              Undo
            </Button>
          </>
        ) : (
          <>
            <Button
              key="approve"
              kind="main"
              icon="send"
              onClick={() => {
                onApprove();
                focusLastButton();
              }}
            >
              Approve and send
            </Button>
            <Button key="edit" icon="edit" onClick={onEdit}>
              Change it
            </Button>
          </>
        )}
      </div>
    </article>
  );
}
