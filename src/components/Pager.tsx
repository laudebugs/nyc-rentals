import { keepFocus } from "./focus-after-redraw";
import { IconButton } from "./IconButton";

interface PagerProps {
  label: string;
  /** Counts from 1. */
  page: number;
  pageCount: number;
  onChange: (page: number) => void;
}

export function Pager({ label, page, pageCount, onChange }: PagerProps) {
  const turnTo = (nextPage: number, button: HTMLButtonElement) => {
    onChange(nextPage);
    keepFocus(button);
  };
  return (
    <nav aria-label={label} className="pager">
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
