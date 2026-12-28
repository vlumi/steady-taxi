import { expect, test } from "vitest";
import { fitTo, panBy, toMap, viewBoxOf, zoomAt } from "./viewport.ts";

const size = { width: 200, height: 100 };
const view = { center: { x: 50, y: 20 }, metresPerPixel: 0.5 };

test("screen pixels map to metres with north up", () => {
  expect(toMap(view, size, { x: 100, y: 50 })).toEqual({ x: 50, y: 20 });
  expect(toMap(view, size, { x: 0, y: 0 })).toEqual({ x: 0, y: 45 });
});

test("fitting shows every point, limited by the tighter dimension", () => {
  const fitted = fitTo(
    [
      { x: 0, y: 0 },
      { x: 100, y: 100 },
    ],
    size,
    1,
  );

  expect(fitted).toEqual({ center: { x: 50, y: 50 }, metresPerPixel: 1 });
});

test("dragging moves the map with the pointer", () => {
  const grabbed = toMap(view, size, { x: 40, y: 40 });

  const panned = panBy(view, { x: 30, y: -10 });

  expect(toMap(panned, size, { x: 70, y: 30 })).toEqual(grabbed);
});

test("zooming keeps the point under the pointer in place", () => {
  const pixel = { x: 30, y: 80 };
  const before = toMap(view, size, pixel);

  const zoomed = zoomAt(view, size, pixel, 0.5);

  expect(zoomed.metresPerPixel).toBe(0.25);
  expect(toMap(zoomed, size, pixel)).toEqual(before);
});

test("zooming stops at the limits", () => {
  expect(zoomAt(view, size, { x: 0, y: 0 }, 1000).metresPerPixel).toBe(5);
  expect(zoomAt(view, size, { x: 0, y: 0 }, 0.001).metresPerPixel).toBe(0.02);
});

test("the viewBox covers the visible metres with y negated", () => {
  expect(viewBoxOf(view, size)).toBe("0 -45 100 50");
});
