import { type FocusEvent, type KeyboardEvent, type RefObject, useCallback, useRef, useState } from "react";
import { useOutsidePress } from "./useOutsidePress";

interface Popup {
  isOpen: boolean;
  toggle: () => void;
  close: () => void;
  /** Closes the panel and gives the keyboard back to the button that opened it. */
  closeAndFocusButton: () => void;
  /** Goes on the element that holds both the button and the panel. */
  boxProps: {
    ref: RefObject<HTMLDivElement | null>;
    onKeyDown: (event: KeyboardEvent) => void;
    onBlur: (event: FocusEvent) => void;
  };
}

/** A button that opens a panel. Escape, a click elsewhere and Tab out of the panel all close it. */
export function usePopup(): Popup {
  const [isOpen, setIsOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setIsOpen(false), []);
  useOutsidePress(boxRef, isOpen, close);
  const focusButton = () => boxRef.current?.querySelector("button")?.focus();
  const closeAndFocusButton = () => {
    close();
    focusButton();
  };

  return {
    isOpen,
    toggle: () => {
      // Safari does not focus a button on click, and Escape needs the focus inside the box.
      focusButton();
      setIsOpen(!isOpen);
    },
    close,
    closeAndFocusButton,
    boxProps: {
      ref: boxRef,
      onKeyDown: (event) => {
        if (event.key !== "Escape" || !isOpen) return;
        // Escape closes one layer at a time: this panel, and not the dialog around it.
        event.stopPropagation();
        event.preventDefault();
        closeAndFocusButton();
      },
      // A click on plain text inside has no new target, and leaves the panel open.
      onBlur: (event) => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) close();
      },
    },
  };
}
