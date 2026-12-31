const LINE_WIDTHS = [70, 58, 64, 74, 61];

/** Grey rows where homes will be. */
export function LoadingRows({ label, count = 3 }: { label: string; count?: 1 | 2 | 3 | 4 | 5 }) {
  return (
    <div className="loading" role="status" aria-label={label}>
      {LINE_WIDTHS.slice(0, count).map((width) => (
        <div key={width}>
          <span className="bone" />
          <span className="lines">
            <span className="bone" style={{ width: `${width}%` }} />
            <span className="bone" style={{ width: `${width - 22}%` }} />
          </span>
        </div>
      ))}
    </div>
  );
}
