/**
 * Moves the keyboard after a control has removed itself, so it never falls back to the top of the page.
 * `find` runs once React has redrawn the part.
 */
export function focusAfterRedraw(find: () => HTMLElement | null | undefined): void {
  setTimeout(() => find()?.focus(), 0);
}

/** Keeps the keyboard on a button that may switch itself off or move. Then the button beside it takes over. */
export function keepFocus(button: HTMLButtonElement): void {
  focusAfterRedraw(() => (button.disabled ? button.parentElement?.querySelector("button:not([disabled])") : button));
}
