import { useId } from "react";
import { FieldMessage } from "./FieldMessage";

interface NoteFieldProps {
  label: string;
  value: string;
  onChange: (note: string) => void;
  mostCharacters: number;
  placeholder?: string;
}

/** Several lines of the person's own words. Text that runs over is kept, so nothing pasted is lost without a word. */
export function NoteField({ label, value, onChange, mostCharacters, placeholder }: NoteFieldProps) {
  const id = useId();
  const left = mostCharacters - value.length;
  const isOver = left < 0;
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <textarea
        id={id}
        className={isOver ? "input bad" : "input"}
        rows={3}
        value={value}
        placeholder={placeholder}
        aria-describedby={`${id}-message`}
        aria-invalid={isOver || undefined}
        onChange={(event) => onChange(event.target.value)}
      />
      <div id={`${id}-message`}>
        <FieldMessage kind={isOver ? "wrong" : "help"}>
          {isOver ? `${-left} characters too many` : `${left} characters left`}
        </FieldMessage>
      </div>
      {/* The count changes with every letter, so only going over the limit is read out. */}
      <span className="sr" role="status">
        {isOver && "This note is too long"}
      </span>
    </div>
  );
}
