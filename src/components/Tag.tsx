import type { ReactNode } from "react";
import { Icon } from "./Icon";

interface TagProps {
  kind?: "ok" | "warn" | "error" | "accent" | "plain" | "framed";
  children: ReactNode;
}

const MARK = {
  ok: <Icon name="ok" />,
  warn: <Icon name="warn" />,
  error: <Icon name="error" />,
  accent: <span className="dot full" />,
  plain: <span className="dot" />,
  framed: null,
} as const;

/** A mark and a word together, so color never says it alone. */
export function Tag({ kind = "plain", children }: TagProps) {
  return (
    <span className={`tag ${kind}`}>
      {MARK[kind]}
      {children}
    </span>
  );
}
