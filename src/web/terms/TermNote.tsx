import { useRef } from "react";
import { Icon } from "../../components/Icon";
import { Link } from "../../components/Link";
import { useKeepOnScreen } from "../../components/useKeepOnScreen";
import { usePopup } from "../../components/usePopup";
import { type Term, termAnchor } from "./terms";

interface TermNoteProps {
  /** Names the panel, and ends the label of the button, as in "What does this mean? Affordable homes". */
  about: string;
  terms: readonly Term[];
}

/** A small "i" that opens what the words beside it mean. It works by touch and keyboard, which a hover does not. */
export function TermNote({ about, terms }: TermNoteProps) {
  const { isOpen, toggle, boxProps } = usePopup();
  return (
    <div className="pop term-note" {...boxProps}>
      <button
        type="button"
        className="term-button"
        aria-expanded={isOpen}
        aria-label={`What does this mean? ${about}`}
        onClick={toggle}
      >
        <Icon name="info" />
      </button>
      {isOpen && <TermPanel about={about} terms={terms} />}
    </div>
  );
}

function TermPanel({ about, terms }: TermNoteProps) {
  const ref = useRef<HTMLDivElement>(null);
  useKeepOnScreen(ref);
  const [first, ...others] = terms;
  return (
    // A press on the words must keep the focus in here, where Escape closes the note.
    <div ref={ref} className="float term-panel" role="dialog" aria-label={about} tabIndex={-1}>
      <dl>
        {terms.map((term) => (
          <div key={term.label}>
            <dt>
              <Icon name={term.icon} /> {term.tagLabel ?? term.label}
            </dt>
            <dd>{term.definition}</dd>
          </div>
        ))}
      </dl>
      <Link href={first && others.length === 0 ? `/terms#${termAnchor(first)}` : "/terms"}>All terms and signs</Link>
    </div>
  );
}
