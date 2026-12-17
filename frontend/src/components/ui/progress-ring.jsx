const RADIUS = 45;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

/** A ring filled to done / target, full from the target on. Only for the eye: say the numbers in text. */
export function ProgressRing({ done, target, ...props }) {
  const filled = Math.min(done / target, 1) * CIRCUMFERENCE;
  return (
    <svg viewBox="0 0 104 104" fill="none" strokeWidth="11" aria-hidden="true" {...props}>
      <g transform="rotate(-90 52 52)">
        <circle cx="52" cy="52" r={RADIUS} className="stroke-muted" />
        {filled > 0 && (
          <circle
            cx="52" cy="52" r={RADIUS} className="stroke-primary" strokeLinecap="round"
            strokeDasharray={`${filled} ${CIRCUMFERENCE}`}
          />
        )}
      </g>
    </svg>
  );
}
