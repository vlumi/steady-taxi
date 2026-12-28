import type { Crossing, Point } from "@steady-taxi/protocol";
import { memo } from "react";

const STRIPE_METRES = 0.5;

const between = (a: Point, b: Point, t: number): Point => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t,
});

/** The stripes of a zebra crossing: bands across the walking direction, every other one painted. */
function stripesOf({ left, right }: Crossing): Point[][] {
  const [leftStart, leftEnd] = [left[0]!, left.at(-1)!];
  const [rightStart, rightEnd] = [right[0]!, right.at(-1)!];
  const length = Math.hypot(leftEnd.x - leftStart.x, leftEnd.y - leftStart.y);
  const bands = Math.max(1, Math.round(length / STRIPE_METRES));
  return Array.from({ length: Math.ceil(bands / 2) }, (_, i) => {
    const [from, to] = [(2 * i) / bands, Math.min(1, (2 * i + 1) / bands)];
    return [
      between(leftStart, leftEnd, from),
      between(leftStart, leftEnd, to),
      between(rightStart, rightEnd, to),
      between(rightStart, rightEnd, from),
    ];
  });
}

export const CrossingLayer = memo(function CrossingLayer({ crossings }: { crossings: Crossing[] }) {
  return (
    <g className="crossings">
      {crossings.flatMap((crossing) =>
        stripesOf(crossing).map((stripe, i) => (
          <polygon
            key={`${crossing.id}-${i}`}
            points={stripe.map((p) => `${p.x},${-p.y}`).join(" ")}
          />
        )),
      )}
    </g>
  );
});
