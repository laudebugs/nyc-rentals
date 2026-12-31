import type { ReactNode } from "react";
import { Icon, type IconName } from "./Icon";

interface TagProps {
  kind?: "ok" | "warn" | "error" | "accent" | "plain" | "framed";
  /** Takes the place of the mark that belongs to `kind`. */
  icon?: IconName;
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
export function Tag({ kind = "plain", icon, children }: TagProps) {
  return (
    <span className={`tag ${kind}`}>
      {icon ? <Icon name={icon} /> : MARK[kind]}
      {children}
    </span>
  );
}
