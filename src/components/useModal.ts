import { type RefObject, useEffect, useRef } from "react";

/**
 * Opens and closes a `<dialog>` with the state of its owner. The browser then keeps the keyboard inside,
 * and gives it back to the button that opened the dialog.
 */
export function useModal(isOpen: boolean): RefObject<HTMLDialogElement | null> {
  const dialogRef = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || dialog.open === isOpen) return;
    if (isOpen) dialog.showModal();
    else dialog.close();
  }, [isOpen]);
  return dialogRef;
}
