import type { ReactNode } from "react";
import { Icon, type IconName } from "./Icon";

interface NoticeProps {
  kind?: "info" | "ok" | "warn" | "error";
  /** Takes the place of the mark that belongs to the kind. */
  icon?: IconName;
  title: string;
  children: ReactNode;
  actions?: ReactNode;
}

/** Something to know, with no box around it: a mark, words, and a hairline below. */
export function Notice({ kind = "info", icon = kind, title, children, actions }: NoticeProps) {
  return (
    <div className={`notice ${kind}`} role={kind === "error" ? "alert" : undefined}>
      <Icon name={icon} />
      <div>
        <h3>{title}</h3>
        <p>{children}</p>
      </div>
      {actions && <div className="actions">{actions}</div>}
    </div>
  );
}
