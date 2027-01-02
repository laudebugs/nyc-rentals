import { type RefObject, useEffect } from "react";

/** More than the address bar of a phone's browser, and less than any keyboard. */
const SMALLEST_KEYBOARD_PX = 120;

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
    // A pinch shrinks the height as much as it raises the scale, so the product changes only with the screen itself.
    const unzoomedHeight = () => visiblePart.height * visiblePart.scale;
    let heightBefore = unzoomedHeight();
    const handleScreenResize = () => {
      const height = unzoomedHeight();
      if (heightBefore - height >= SMALLEST_KEYBOARD_PX) {
        heightBefore = height;
        keepInSight();
      }
      heightBefore = Math.max(heightBefore, height);
    };
    // It also reports the first size, and every later one as the suggestions change.
    const listSize = new ResizeObserver(keepInSight);
    listSize.observe(list);
    visiblePart.addEventListener("resize", handleScreenResize);
    return () => {
      listSize.disconnect();
      visiblePart.removeEventListener("resize", handleScreenResize);
    };
  }, [listRef]);
}
