import type { ReactNode } from "react";

/** Buttons that belong together and share their borders, such as zoom in and zoom out. */
export function ButtonGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    // biome-ignore lint/a11y/useSemanticElements: a fieldset is for form fields, and these are actions.
    <div className="group" role="group" aria-label={label}>
      {children}
    </div>
  );
}
