import type { ReactNode } from "react";
import { Icon } from "./Icon";

interface FailedPageProps {
  kind: "not-found" | "error";
  title: string;
  /** What is safe, or where the thing went. */
  text: string;
  actions: ReactNode;
}

/** Takes the place of a page that is not there or did not load. */
export function FailedPage({ kind, title, text, actions }: FailedPageProps) {
  return (
    <div className="failed">
      <Icon name={kind === "not-found" ? "ask" : "error"} size="large" />
      <h1>{title}</h1>
      <p className="soft">{text}</p>
      <div className="actions">{actions}</div>
    </div>
  );
}
