import type { ReactNode } from "react";
import { Icon } from "./Icon";

interface FieldMessageProps {
  id?: string;
  kind?: "help" | "wrong" | "right";
  children: ReactNode;
}

const KIND_CLASS = { help: "say", wrong: "say bad", right: "say ok" } as const;

/** The line under a field: help, what is wrong, or that it is right. */
export function FieldMessage({ id, kind = "help", children }: FieldMessageProps) {
  return (
    <p id={id} className={KIND_CLASS[kind]}>
      {kind === "wrong" && <Icon name="error" />}
      {kind === "right" && <Icon name="ok" />}
      <span>{children}</span>
    </p>
  );
}
