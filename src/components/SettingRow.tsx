import type { ReactNode } from "react";

interface SettingRowProps {
  title: string;
  note: string;
  /** The control, or the value of a setting that cannot change. */
  children: ReactNode;
}

export function SettingRow({ title, note, children }: SettingRowProps) {
  return (
    <div className="setting">
      <span>
        <span className="strong">{title}</span>
        <span className="note">{note}</span>
      </span>
      {children}
    </div>
  );
}
