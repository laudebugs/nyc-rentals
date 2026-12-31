import type { ReactNode } from "react";

/** One component of the catalogue, with every state it can take. */
export function Part({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <section className="part">
      <h2>{title}</h2>
      {note && <p className="note">{note}</p>}
      <div className="body">{children}</div>
    </section>
  );
}

/** Samples side by side. */
export function Samples({ children }: { children: ReactNode }) {
  return <div className="specs">{children}</div>;
}

export function Sample({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div className="spec">
      <span className="cap">{name}</span>
      {children}
    </div>
  );
}
