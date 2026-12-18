// A number with − and + beside it, for how many of something. A large stock (rounds by the
// hundred) also gets a big step either side, clamped to 0 and the stock. The big steps' places are
// kept when there are none, so steppers in a column line up as a table.
import type { ReactNode } from "react";

/** The big step for a stock of `max`: none for a handful. */
const bigStep = (max: number) => (max > 100 ? 100 : max > 10 ? 10 : 0);

export function Stepper({
  value,
  max,
  onChange,
  noMore = false,
  children,
}: {
  value: number;
  max: number;
  onChange: (n: number) => void;
  /** + is off for another reason (it can't be carried). */
  noMore?: boolean;
  /** More buttons after +. */
  children?: ReactNode;
}) {
  const big = bigStep(max);
  const to = (n: number) => onChange(Math.max(0, Math.min(max, n)));
  const more = noMore || value >= max;
  return (
    <span className="stepper">
      {big > 0 ? (
        <button className="mini stepper-big" disabled={value <= 0} onClick={() => to(value - big)}>
          −{big}
        </button>
      ) : (
        <span className="stepper-big" aria-hidden />
      )}
      <button className="mini" disabled={value <= 0} onClick={() => to(value - 1)}>
        −
      </button>
      <span className="stepper-count">{value}</span>
      <button className="mini" disabled={more} onClick={() => to(value + 1)}>
        +
      </button>
      {big > 0 ? (
        <button className="mini stepper-big" disabled={more} onClick={() => to(value + big)}>
          +{big}
        </button>
      ) : (
        <span className="stepper-big" aria-hidden />
      )}
      {children}
    </span>
  );
}
