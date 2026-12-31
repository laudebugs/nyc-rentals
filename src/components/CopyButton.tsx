import { useState } from "react";
import { Button } from "./Button";

/** Copies text, and says on the button whether that worked. */
export function CopyButton({ text, children }: { text: string; children: string }) {
  const [last, setLast] = useState<{ text: string; result: "copied" | "failed" } | null>(null);
  // Other text to copy starts afresh.
  const result = last?.text === text ? last.result : null;
  const copy = async (button: HTMLButtonElement) => {
    // Safari does not focus a button on click, and the words go back when the focus leaves.
    button.focus();
    try {
      await navigator.clipboard.writeText(text);
      setLast({ text, result: "copied" });
    } catch (error) {
      // The browser refuses without permission or a secure page.
      console.warn("Could not copy to the clipboard", error);
      setLast({ text, result: "failed" });
    }
  };
  const label = { copied: "Copied", failed: "Could not copy" };
  return (
    <span aria-live="polite">
      <Button
        icon={result === "copied" ? "check" : "copy"}
        onClick={(event) => copy(event.currentTarget)}
        onBlur={() => setLast(null)}
      >
        {result ? label[result] : children}
      </Button>
    </span>
  );
}
