import type { ButtonProps } from "./Button";
import { Icon, type IconName } from "./Icon";
import { Tooltip } from "./Tooltip";

interface IconButtonProps extends Omit<ButtonProps, "kind" | "icon" | "iconAfter" | "isBusy" | "children"> {
  /** The name of the action, read out by screen readers and shown on hover and focus. */
  label: string;
  icon: IconName;
  kind?: "line" | "quiet";
  /** Extra words for the tooltip, such as "Cmd B". */
  shortcut?: string;
}

export function IconButton({ label, icon, kind = "line", shortcut, className = "", ...rest }: IconButtonProps) {
  return (
    <button type="button" className={`btn icon ${kind} ${className}`} aria-label={label} {...rest}>
      <Icon name={icon} />
      <Tooltip text={shortcut ? `${label} (${shortcut})` : label} />
    </button>
  );
}
