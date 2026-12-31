import { type ReactNode, useRef } from "react";
import { focusAfterRedraw } from "./focus-after-redraw";
import { Icon } from "./Icon";

export interface FilterToken {
  id: string;
  label: string;
  onRemove: () => void;
}

interface FilterTokensProps {
  tokens: readonly FilterToken[];
  /** Shown when nothing is chosen. */
  emptyText?: string;
  /** Follows the tokens, such as a "Clear all" button. */
  children?: ReactNode;
  className?: string;
  /** Where the keyboard goes when the last token is gone. */
  findNextFocus?: () => HTMLElement | null | undefined;
}

/** The chosen filters. Each one can be removed on its own. */
export function FilterTokens({
  tokens,
  emptyText,
  children,
  className = "chips tokens",
  findNextFocus,
}: FilterTokensProps) {
  const listRef = useRef<HTMLDivElement>(null);
  const remove = (token: FilterToken, index: number) => {
    token.onRemove();
    focusAfterRedraw(() => {
      const left = listRef.current?.querySelectorAll<HTMLElement>(".token button") ?? [];
      return left[index] ?? left[left.length - 1] ?? findNextFocus?.();
    });
  };
  return (
    <div className={className} ref={listRef}>
      {tokens.map((token, index) => (
        <span key={token.id} className="token">
          {token.label}
          <button type="button" aria-label={`Remove ${token.label}`} onClick={() => remove(token, index)}>
            <Icon name="close" />
          </button>
        </span>
      ))}
      {tokens.length === 0 && emptyText && <span className="note">{emptyText}</span>}
      {children}
    </div>
  );
}
