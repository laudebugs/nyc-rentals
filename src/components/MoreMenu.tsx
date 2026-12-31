import { type KeyboardEvent, useEffect, useRef } from "react";
import { Icon, type IconName } from "./Icon";
import { IconButton } from "./IconButton";
import { usePopup } from "./usePopup";

export interface MenuAction {
  label: string;
  icon: IconName;
  onSelect: () => void;
  /** The key that does the same, shown on the right. */
  shortcut?: string;
}

interface MoreMenuProps {
  /** Names the menu and its button, such as "More for this home". */
  label: string;
  actions: readonly MenuAction[];
  /** Comes last, below a line. */
  dangerAction?: MenuAction;
}

const STEP_BY_KEY: Record<string, number> = { ArrowDown: 1, ArrowUp: -1 };

function moveBetweenItems(event: KeyboardEvent<HTMLDivElement>) {
  const items = [...event.currentTarget.querySelectorAll<HTMLElement>("[role=menuitem]")];
  const current = items.findIndex((item) => item.matches(":focus"));
  const step = STEP_BY_KEY[event.key];
  let next: number;
  if (step) next = (current + step + items.length) % items.length;
  else if (event.key === "Home") next = 0;
  else if (event.key === "End") next = items.length - 1;
  else return;
  event.preventDefault();
  items[next]?.focus();
}

/** A short list of things to do with one home, list or letter. */
export function MoreMenu({ label, actions, dangerAction }: MoreMenuProps) {
  const { isOpen, toggle, closeAndFocusButton, boxProps } = usePopup();
  const menuRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (isOpen) menuRef.current?.querySelector<HTMLElement>("[role=menuitem]")?.focus();
  }, [isOpen]);
  const item = (action: MenuAction, className = "opt") => (
    <button
      key={action.label}
      type="button"
      role="menuitem"
      tabIndex={-1}
      className={className}
      onClick={() => {
        closeAndFocusButton();
        action.onSelect();
      }}
    >
      <Icon name={action.icon} />
      <span className="grow">{action.label}</span>
      {action.shortcut && <kbd className="key">{action.shortcut}</kbd>}
    </button>
  );
  return (
    <div className="pop" {...boxProps}>
      <IconButton label={label} icon="more" aria-haspopup="menu" aria-expanded={isOpen} onClick={toggle} />
      {isOpen && (
        <div className="float more-menu" role="menu" aria-label={label} onKeyDown={moveBetweenItems} ref={menuRef}>
          {actions.map((action) => item(action))}
          {dangerAction && (
            <>
              <hr className="rule" />
              {item(dangerAction, "opt danger")}
            </>
          )}
        </div>
      )}
    </div>
  );
}
