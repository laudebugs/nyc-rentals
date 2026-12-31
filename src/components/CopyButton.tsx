import { useState } from "react";
import { Button } from "./Button";

/** Copies text, and says on the button whether that worked. */
export function CopyButton({ text, children }: { text: string; children: string }) {
  const [result, setResult] = useState<"copied" | "failed" | null>(null);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setResult("copied");
    } catch (error) {
      // The browser refuses without permission or a secure page.
      console.warn("Could not copy to the clipboard", error);
      setResult("failed");
    }
  };
  const label = { copied: "Copied", failed: "Could not copy" };
  return (
    <span aria-live="polite">
      <Button icon={result === "copied" ? "check" : "copy"} onClick={copy} onBlur={() => setResult(null)}>
        {result ? label[result] : children}
      </Button>
    </span>
  );
}
