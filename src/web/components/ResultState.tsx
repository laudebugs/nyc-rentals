import type { ReactNode } from "react";
import { Button } from "../../components/Button";
import { EmptyState } from "../../components/EmptyState";
import { LoadingRows } from "../../components/LoadingRows";
import { Notice } from "../../components/Notice";
import { Pager } from "../../components/Pager";
import { MOST_PAGES } from "../explorer/search";

export interface ResultStateProps {
  isLoading: boolean;
  hasFailed: boolean;
  onRetry: () => void;
  /** Null until the first answer. */
  count: number | null;
  /** Such as "buildings". */
  things: string;
  emptyText: string;
  onClear: () => void;
  children: ReactNode;
}

/** What a list shows while it waits, when it failed and when nothing matches. Otherwise the rows. */
export function ResultState(props: ResultStateProps) {
  const { isLoading, hasFailed, onRetry, count, things, emptyText, onClear, children } = props;
  if (hasFailed) {
    return (
      <Notice
        kind="error"
        title={`The ${things} did not load`}
        actions={<Button onClick={onRetry}>Load them again</Button>}
      >
        Your filters are still set.
      </Notice>
    );
  }
  if (count === null) return <LoadingRows label={`Looking for ${things}`} count={5} />;
  if (count === 0 && !isLoading) {
    return (
      <EmptyState title={`No ${things} match`} actions={<Button onClick={onClear}>Clear all filters</Button>}>
        {emptyText}
      </EmptyState>
    );
  }
  return (
    // Old rows stay while the next ones load, and say so.
    <div className={isLoading ? "is-stale" : undefined} aria-busy={isLoading}>
      {children}
    </div>
  );
}

export const PAGE_SIZE = 50;

/** Pages below a list, once it has more than one. */
export function ListPager(props: { label: string; total: number; page: number; onChange: (page: number) => void }) {
  const pageCount = Math.min(MOST_PAGES, Math.ceil(props.total / PAGE_SIZE));
  if (pageCount <= 1) return null;
  return <Pager label={props.label} page={props.page} pageCount={pageCount} onChange={props.onChange} />;
}
