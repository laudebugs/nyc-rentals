import { Tag } from "../../components/Tag";
import type { Term } from "./terms";

/** A tag with the sign of its term, which is the same everywhere in the app. */
export function TermTag({ term, kind }: { term: Term; kind?: "accent" | "framed" }) {
  return (
    <Tag kind={kind} icon={term.icon}>
      {term.tagLabel ?? term.label}
    </Tag>
  );
}
