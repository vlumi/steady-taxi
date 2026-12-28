import type { SlowDownReason } from "@steady-taxi/protocol";
import { expect, test } from "vitest";
import { describeSlowDown } from "./reasons.ts";

const reason = (overrides: Partial<SlowDownReason>): SlowDownReason => ({
  x: 0,
  y: 0,
  behavior: "crosswalk",
  status: "approaching",
  distance: 10,
  ...overrides,
});

test("nothing to say when nothing is slowing the taxi", () => {
  expect(describeSlowDown([])).toBeNull();
});

test("tells approaching from stopped", () => {
  expect(describeSlowDown([reason({})])).toBe("slowing for a crossing");
  expect(describeSlowDown([reason({ status: "stopped" })])).toBe("waiting at a crossing");
});

test("speaks of the nearest reason", () => {
  const reasons = [
    reason({ behavior: "traffic-signal", distance: 40 }),
    reason({ behavior: "stop-sign", distance: 5 }),
  ];

  expect(describeSlowDown(reasons)).toBe("slowing for a stop sign");
});

test("falls back to the behaviour's own name", () => {
  expect(describeSlowDown([reason({ behavior: "bidirectional-traffic" })])).toBe(
    "slowing for bidirectional traffic",
  );
});
