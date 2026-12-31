import { Button } from "./Button";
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
  return (
    <article className="card letter">
      <p className="note">{kicker}</p>
      <h3>{home}</h3>
      <p>{preview}</p>
      <div className="actions" aria-live="polite">
        {isApproved ? (
          <>
            <Tag kind="ok">Approved. It goes out in a minute.</Tag>
            <Button kind="text" onClick={onUndo}>
              Undo
            </Button>
          </>
        ) : (
          <>
            <Button kind="main" icon="send" onClick={onApprove}>
              Approve and send
            </Button>
            <Button icon="edit" onClick={onEdit}>
              Change it
            </Button>
          </>
        )}
      </div>
    </article>
  );
}
