import { type RefObject, useLayoutEffect } from "react";

const SPACE_AT_EDGE_PX = 24;

/** Moves an open panel to the left by as much as it would pass the right edge of the screen. */
export function useKeepOnScreen(ref: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const panel = ref.current;
    if (!panel) return;
    const { left, right } = panel.getBoundingClientRect();
    const past = right - (document.documentElement.clientWidth - SPACE_AT_EDGE_PX);
    // On a phone a panel fills the width, so there is no room to move it.
    const move = Math.min(past, left - SPACE_AT_EDGE_PX);
    if (move > 0) panel.style.translate = `${-move}px`;
  }, [ref]);
}
