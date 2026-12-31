import { useRef } from "react";
import { focusNext } from "./focus-next";
import { IconButton } from "./IconButton";

interface PagerProps {
  label: string;
  /** Counts from 1. */
  page: number;
  pageCount: number;
  onChange: (page: number) => void;
}

export function Pager({ label, page, pageCount, onChange }: PagerProps) {
  const pagerRef = useRef<HTMLElement>(null);
  const turnTo = (nextPage: number, button: HTMLButtonElement) => {
    onChange(nextPage);
    // The button switches itself off on the first and last page, so the keyboard moves to its neighbour.
    focusNext(() => (button.disabled ? pagerRef.current?.querySelector("button:not([disabled])") : button));
  };
  return (
    <nav aria-label={label} className="pager" ref={pagerRef}>
      <IconButton
        label="Page before"
        icon="left"
        disabled={page <= 1}
        onClick={(event) => turnTo(page - 1, event.currentTarget)}
      />
      <span className="num">
        Page {page} of {pageCount}
      </span>
      <IconButton
        label="Page after"
        icon="right"
        disabled={page >= pageCount}
        onClick={(event) => turnTo(page + 1, event.currentTarget)}
      />
    </nav>
  );
}
