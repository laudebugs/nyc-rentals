import { type RefObject, useEffect } from "react";

/** Calls `onPress` for a press outside the box. Give it a stable function, such as a state setter in `useCallback`. */
export function useOutsidePress(boxRef: RefObject<HTMLElement | null>, isOn: boolean, onPress: () => void): void {
  useEffect(() => {
    if (!isOn) return;
    // Not `mousedown`: iOS sends that only for a tap on something it takes for a control.
    const onPointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !boxRef.current?.contains(event.target)) onPress();
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [boxRef, isOn, onPress]);
}
