import type { Point } from "@steady-taxi/protocol";
import { useEffect, useState } from "react";

const SPACING = 2;
const LONGEST = 500;
/** A jump this far in one step means the taxi was placed anew, not driven. */
const JUMP = 30;

/** Where the taxi has lately been, a point every couple of metres. */
export function useTrail(position: Point | null): Point[] {
  const [trail, setTrail] = useState<Point[]>([]);
  const x = position?.x;
  const y = position?.y;

  useEffect(() => {
    if (x === undefined || y === undefined) return;
    setTrail((points) => {
      const last = points.at(-1);
      const moved = last ? Math.hypot(x - last.x, y - last.y) : Infinity;
      if (moved > JUMP) return [{ x, y }];
      return moved < SPACING ? points : [...points.slice(-LONGEST), { x, y }];
    });
  }, [x, y]);

  return trail;
}
