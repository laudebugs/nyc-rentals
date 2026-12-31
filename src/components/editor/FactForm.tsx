import { type FormEvent, useRef, useState } from "react";
import { Button } from "../Button";
import { TextField } from "../TextField";
import type { LetterFact } from "./fact-node";
import { useFocusAfterClick } from "./useFocusAfterClick";

interface FactFormProps {
  fact: LetterFact;
  onSave: (value: string | null) => void;
  onCancel: () => void;
}

/** Changes a fact everywhere it stands in the letter. */
export function FactForm({ fact, onSave, onCancel }: FactFormProps) {
  const [text, setText] = useState(fact.value ?? "");
  const inputRef = useRef<HTMLInputElement>(null);
  useFocusAfterClick(inputRef);
  const save = (event: FormEvent) => {
    event.preventDefault();
    // The letter may sit in a form of its own, which this must not send.
    event.stopPropagation();
    onSave(text.trim() || null);
  };
  return (
    <form
      className="ed-ask"
      aria-label={`Change ${fact.label.toLowerCase()}`}
      onSubmit={save}
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        event.stopPropagation();
        onCancel();
      }}
    >
      <TextField ref={inputRef} label={fact.label} value={text} onChange={setText} />
      <Button type="submit" kind="main">
        Save
      </Button>
      <Button kind="text" onClick={onCancel}>
        Cancel
      </Button>
    </form>
  );
}
