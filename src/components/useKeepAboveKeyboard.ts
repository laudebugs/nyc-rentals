import { type RefObject, useEffect } from "react";

/**
 * Scrolls a typed field to the top while its open list would end below the part of the screen that is still visible.
 * On a phone the keyboard covers the lower half, and it can come up after the list does. A list without a typed field
 * brings up no keyboard, so it stays where it is.
 */
export function useKeepAboveKeyboard(listRef: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const list = listRef.current;
    const field = list?.parentElement?.querySelector(":scope > :not(.float) input")?.closest(".field");
    const visiblePart = window.visualViewport;
    if (!list || !field || !visiblePart || !window.matchMedia("(pointer: coarse)").matches) return;
    const keepInSight = () => {
      const visibleBottom = visiblePart.offsetTop + visiblePart.height;
      if (list.getBoundingClientRect().bottom > visibleBottom) field.scrollIntoView({ block: "start" });
    };
    keepInSight();
    visiblePart.addEventListener("resize", keepInSight);
    return () => visiblePart.removeEventListener("resize", keepInSight);
  }, [listRef]);
}
