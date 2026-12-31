import { useId } from "react";

interface ProgressBarProps {
  label: string;
  done: number;
  total: number;
}

export function ProgressBar({ label, done, total }: ProgressBarProps) {
  const id = useId();
  const percent = total > 0 ? Math.min(100, (done / total) * 100) : 0;
  return (
    <div className="progress">
      <div>
        <span id={id}>{label}</span>
        <span className="num">
          {done} of {total}
        </span>
      </div>
      <div
        className="bar"
        role="progressbar"
        aria-labelledby={id}
        aria-valuenow={done}
        aria-valuemin={0}
        aria-valuemax={total}
      >
        <span style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}
