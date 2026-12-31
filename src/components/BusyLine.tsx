import { Icon } from "./Icon";

/** For a wait of unknown length. The words say what is happening. */
export function BusyLine({ children }: { children: string }) {
  return (
    <span className="busy" role="status">
      <Icon name="spin" className="spin" />
      {children}
    </span>
  );
}
