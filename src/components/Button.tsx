import type { ComponentPropsWithRef } from "react";
import { Icon, type IconName } from "./Icon";

export interface ButtonProps extends ComponentPropsWithRef<"button"> {
  /** One main button to a page. `danger` opens a question; `danger-sure` does what cannot be undone. */
  kind?: "main" | "line" | "text" | "quiet" | "danger" | "danger-sure";
  icon?: IconName;
  iconAfter?: IconName;
  /** Shows a turning mark. The words should say what is happening, such as "Sending". */
  isBusy?: boolean;
}

const KIND_CLASS = {
  main: "main",
  line: "line",
  text: "text",
  quiet: "quiet",
  danger: "danger",
  "danger-sure": "danger sure",
} as const;

export function Button({
  kind = "line",
  icon,
  iconAfter,
  isBusy = false,
  className = "",
  onClick,
  children,
  ...rest
}: ButtonProps) {
  return (
    <button
      type="button"
      className={`btn ${KIND_CLASS[kind]} ${className}`}
      aria-busy={isBusy || undefined}
      // A busy button keeps the keyboard, which `disabled` would drop, and ignores a second press.
      aria-disabled={isBusy || undefined}
      onClick={isBusy ? (event) => event.preventDefault() : onClick}
      {...rest}
    >
      {isBusy ? <Icon name="spin" className="spin" /> : icon && <Icon name={icon} />}
      {children}
      {iconAfter && <Icon name={iconAfter} />}
    </button>
  );
}
