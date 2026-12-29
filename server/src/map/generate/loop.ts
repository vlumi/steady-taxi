import type { Point } from "@steady-taxi/protocol";
import { arc, straight } from "./curves.ts";
import { MapDraft } from "./draft.ts";

export type LoopOptions = {
  /** Metres: the length of each straight, and the radius of each bend at the road's middle. */
  straight: number;
  radius: number;
  lanes: number;
  laneWidth: number;
  speedLimit: number;
};

export const DEFAULT_LOOP: LoopOptions = {
  straight: 240,
  radius: 45,
  lanes: 2,
  laneWidth: 3.5,
  speedLimit: 30,
};

const STRAIGHT_PIECES = 2;
const BEND_PIECES = 2;
const POINTS_PER_PIECE = 12;

/**
 * A loop track: two straights joined by two half-circle bends, driven anticlockwise,
 * with lanes side by side that can be changed between.
 */
export function loopTrack(options: LoopOptions = DEFAULT_LOOP): MapDraft {
  const draft = new MapDraft();
  const { lanes, laneWidth, speedLimit } = options;
  const outerEdge = (-lanes * laneWidth) / 2;

  for (let piece = 0; piece < 2 * (STRAIGHT_PIECES + BEND_PIECES); piece++) {
    for (let lane = 0; lane < lanes; lane++) {
      const right = outerEdge + lane * laneWidth;
      draft.lane({
        left: lineOf(options, piece, right + laneWidth),
        right: lineOf(options, piece, right),
        leftKind: lane === lanes - 1 ? "solid" : "dashed",
        rightKind: lane === 0 ? "solid" : "dashed",
        speedLimit,
      });
    }
  }
  return draft;
}

/** One piece of a line running round the loop, a number of metres inside the road's middle. */
function lineOf({ straight: length, radius }: LoopOptions, piece: number, inside: number): Point[] {
  const half = length / 2;
  const r = radius - inside;
  const perSide = STRAIGHT_PIECES + BEND_PIECES;
  const [side, part] = [Math.floor(piece / perSide), piece % perSide];
  // The bottom straight runs east and the right-hand bend turns it north; the other side mirrors both.
  const turn = (points: Point[]) =>
    side === 0 ? points : points.map(({ x, y }) => ({ x: -x, y: -y }));

  if (part < STRAIGHT_PIECES) {
    const x = (at: number) => -half + (length * at) / STRAIGHT_PIECES;
    return turn(straight({ x: x(part), y: -r }, { x: x(part + 1), y: -r }, POINTS_PER_PIECE));
  }
  const angle = (at: number) => -Math.PI / 2 + (Math.PI * at) / BEND_PIECES;
  const bend = part - STRAIGHT_PIECES;
  return turn(arc({ x: half, y: 0 }, r, angle(bend), angle(bend + 1), POINTS_PER_PIECE));
}
