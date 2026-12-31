import { type FocusEvent, type KeyboardEvent, type RefObject, useEffect, useRef, useState } from "react";

interface Popup {
  isOpen: boolean;
  toggle: () => void;
  close: () => void;
  /** Closes the panel and gives the keyboard back to the button that opened it. */
  closeToButton: () => void;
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
  const close = () => setIsOpen(false);
  const closeToButton = () => {
    close();
    boxRef.current?.querySelector("button")?.focus();
  };

  useEffect(() => {
    if (!isOpen) return;
    const onMouseDown = (event: MouseEvent) => {
      if (event.target instanceof Node && !boxRef.current?.contains(event.target)) setIsOpen(false);
    };
    document.addEventListener("mousedown", onMouseDown);
    return () => document.removeEventListener("mousedown", onMouseDown);
  }, [isOpen]);

  return {
    isOpen,
    toggle: () => setIsOpen(!isOpen),
    close,
    closeToButton,
    boxProps: {
      ref: boxRef,
      onKeyDown: (event) => {
        if (event.key !== "Escape" || !isOpen) return;
        // Escape closes one layer at a time: this panel, and not the dialog around it.
        event.stopPropagation();
        event.preventDefault();
        closeToButton();
      },
      // A click on plain text inside has no new target, and leaves the panel open.
      onBlur: (event) => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) close();
      },
    },
  };
}
