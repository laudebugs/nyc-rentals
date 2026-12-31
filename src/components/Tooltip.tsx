/** The name of a button that shows only an icon. The button carries the same name for screen readers. */
export function Tooltip({ text, isShown = false }: { text: string; isShown?: boolean }) {
  return (
    <span className={isShown ? "tip shown" : "tip"} aria-hidden="true">
      {text}
    </span>
  );
}
