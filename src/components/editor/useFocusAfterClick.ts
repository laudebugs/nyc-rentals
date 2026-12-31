import { type RefObject, useEffect } from "react";

/** Moves the keyboard to a field that a click in the editor has opened. */
export function useFocusAfterClick(fieldRef: RefObject<HTMLElement | null>): void {
  // The editor takes the keyboard back at the end of the click, so the field asks for it after that.
  useEffect(() => {
    const timer = setTimeout(() => fieldRef.current?.focus(), 0);
    return () => clearTimeout(timer);
  }, [fieldRef]);
}
