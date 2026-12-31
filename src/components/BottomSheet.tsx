import { type ReactNode, useId } from "react";
import { IconButton } from "./IconButton";
import { useModal } from "./useModal";

interface BottomSheetProps {
  isOpen: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
}

/** A panel from the bottom of a phone, such as the filters. */
export function BottomSheet({ isOpen, title, onClose, children }: BottomSheetProps) {
  const titleId = useId();
  const dialogRef = useModal(isOpen);
  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: Escape and the close button do the same for the keyboard.
    <dialog
      ref={dialogRef}
      className="sheet"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      // Only a click on the veil has the dialog itself as its target.
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="sheet-head">
        <h3 id={titleId}>{title}</h3>
        <IconButton label={`Close ${title.toLowerCase()}`} icon="close" kind="quiet" onClick={onClose} />
      </div>
      <div className="sheet-body">{children}</div>
    </dialog>
  );
}
