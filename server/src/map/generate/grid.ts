import type { Point } from "@steady-taxi/protocol";
import { along, curveBetween, leftOf, offset, straight, type Heading } from "./curves.ts";
import { MapDraft } from "./draft.ts";

export type GridOptions = {
  /** How many junctions across and up. */
  columns: number;
  rows: number;
  /** Metres between junctions, and from a junction's middle to where its roads' lanes end. */
  spacing: number;
  junctionReach: number;
  laneWidth: number;
  speedLimit: number;
  /** The side of the road traffic keeps to. */
  drivesOn: "left" | "right";
};

export const DEFAULT_GRID: GridOptions = {
  columns: 4,
  rows: 3,
  spacing: 130,
  junctionReach: 11,
  laneWidth: 3.4,
  speedLimit: 30,
  drivesOn: "left",
};

const ROAD_POINTS = 10;
const TURN_POINTS = 10;
const DIRECTIONS: Heading[] = [
  { x: 1, y: 0 },
  { x: 0, y: 1 },
  { x: -1, y: 0 },
  { x: 0, y: -1 },
];

/**
 * A grid of city blocks: two-way roads with a lane each way, meeting at crossroads inside
 * the grid, T-junctions along its edges and bends at its corners. Nothing leads out of it.
 */
export function gridCity(options: GridOptions = DEFAULT_GRID): MapDraft {
  const draft = new MapDraft();
  const { columns, rows, spacing, junctionReach, laneWidth, speedLimit, drivesOn } = options;
  /** A lane's middle lies this far to the left of its road's middle. */
  const side = ((drivesOn === "left" ? 1 : -1) * laneWidth) / 2;
  const inGrid = ({ x, y }: Point) => x >= 0 && x < columns && y >= 0 && y < rows;
  const middleOf = ({ x, y }: Point) => ({ x: x * spacing, y: y * spacing });
  /** Where the lane along a heading crosses the edge of a junction, on its way in or out. */
  const mouth = (junction: Point, heading: Heading, reach: number) =>
    along(along(middleOf(junction), heading, reach), leftOf(heading), side);
  const lane = (centre: Point[], ends: [Heading, Heading], turn?: "left" | "right" | "straight") =>
    draft.lane({
      left: offset(centre, laneWidth / 2, ends),
      right: offset(centre, -laneWidth / 2, ends),
      leftKind: turn ? "virtual" : "solid",
      rightKind: turn ? "virtual" : "solid",
      speedLimit,
      turn,
    });

  for (let x = 0; x < columns; x++) {
    for (let y = 0; y < rows; y++) {
      const here = { x, y };
      const arms = DIRECTIONS.filter((heading) => inGrid(along(here, heading, 1)));
      for (const out of arms) {
        lane(
          straight(
            mouth(here, out, junctionReach),
            mouth(along(here, out, 1), out, -junctionReach),
            ROAD_POINTS,
          ),
          [out, out],
        );
        for (const from of arms) {
          const into = { x: -from.x, y: -from.y };
          if (from === out) continue;
          const turning = into.x * out.y - into.y * out.x;
          const way = turning > 0 ? "left" : turning < 0 ? "right" : "straight";
          lane(
            curveBetween(
              mouth(here, into, -junctionReach),
              into,
              mouth(here, out, junctionReach),
              out,
              TURN_POINTS,
            ),
            [into, out],
            arms.length > 2 ? way : undefined,
          );
        }
      }
    }
  }
  return draft;
}
