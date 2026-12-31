import { useId } from "react";
import { Button } from "./Button";
import { useModal } from "./useModal";

interface ConfirmDialogProps {
  isOpen: boolean;
  /** Asks the question, and names the thing. */
  title: string;
  /** Says what is lost. */
  text: string;
  confirmLabel: string;
  cancelLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
}

/** Asks before something that cannot be undone. For anything else, do it and offer Undo in a Toast. */
export function ConfirmDialog(props: ConfirmDialogProps) {
  const id = useId();
  const dialogRef = useModal(props.isOpen);
  return (
    <dialog
      ref={dialogRef}
      className="dialog"
      role="alertdialog"
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-text`}
      onCancel={(event) => {
        // The owner closes the dialog, so its state and the screen never differ.
        event.preventDefault();
        props.onCancel();
      }}
    >
      <h3 id={`${id}-title`}>{props.title}</h3>
      <p id={`${id}-text`}>{props.text}</p>
      <div className="actions end">
        {/* The safe answer comes first, so the browser gives it the keyboard. */}
        <Button onClick={props.onCancel}>{props.cancelLabel}</Button>
        <Button kind="danger-sure" onClick={props.onConfirm}>
          {props.confirmLabel}
        </Button>
      </div>
    </dialog>
  );
}
