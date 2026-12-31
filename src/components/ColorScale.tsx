const STEPS = [0, 1, 2, 3, 4, 5];

/** The key of a map that shades areas from few to many. */
export function ColorScale({ lowLabel, highLabel }: { lowLabel: string; highLabel: string }) {
  return (
    <div className="color-scale">
      <div role="img" aria-label={`Six steps, from ${lowLabel.toLowerCase()} to ${highLabel.toLowerCase()}`}>
        {STEPS.map((step) => (
          <span key={step} className="step" style={{ background: `var(--step-${step})` }} />
        ))}
      </div>
      <div className="note ends">
        <span>{lowLabel}</span>
        <span>{highLabel}</span>
      </div>
    </div>
  );
}
