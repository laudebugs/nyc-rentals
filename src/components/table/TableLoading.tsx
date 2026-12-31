const LINE_WIDTHS = [74, 60, 68, 52];

/** Grey lines in the frame of a table whose rows are on their way. */
export function TableLoading({ label }: { label: string }) {
  return (
    <div className="tb tb-loading" role="status" aria-label={label}>
      {LINE_WIDTHS.map((width) => (
        <span key={width} className="bone" style={{ width: `${width}%` }} />
      ))}
    </div>
  );
}
