/**
 * Moves the keyboard after a control has removed itself, so it never falls back to the top of the page.
 * `find` runs once React has redrawn the part.
 */
export function focusNext(find: () => HTMLElement | null | undefined): void {
  setTimeout(() => find()?.focus(), 0);
}
