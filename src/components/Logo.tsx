/** Corners of the windows on a 44-unit square: 12 wide, 4 apart. The top left one is missing, like a step in a roof. */
const DARK_WINDOWS =
  "M16 0h12v12h-12zM32 0h12v12h-12zM0 16h12v12h-12zM16 16h12v12h-12zM0 32h12v12h-12zM16 32h12v12h-12zM32 32h12v12h-12z";
const LIT_WINDOW = "M32 16h12v12h-12z";

/** The windows of a building with one light on. The name is written beside it, so it stays silent for screen readers. */
export function Logo() {
  return (
    <svg className="logo" viewBox="0 0 44 44" aria-hidden="true">
      <path d={DARK_WINDOWS} />
      <path className="lit" d={LIT_WINDOW} />
    </svg>
  );
}
