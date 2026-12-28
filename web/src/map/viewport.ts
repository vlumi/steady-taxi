import type { Point } from "@steady-taxi/protocol";

/** Which part of the map is on screen. Map y points north; screen y points down. */
export type Viewport = { center: Point; metresPerPixel: number };

export type Size = { width: number; height: number };

const MIN_METRES_PER_PIXEL = 0.02;
const MAX_METRES_PER_PIXEL = 5;

export function fitTo(points: Point[], size: Size, margin = 1.1): Viewport {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const [minX, maxX, minY, maxY] = [
    Math.min(...xs),
    Math.max(...xs),
    Math.min(...ys),
    Math.max(...ys),
  ];
  return {
    center: { x: (minX + maxX) / 2, y: (minY + maxY) / 2 },
    metresPerPixel: Math.max((maxX - minX) / size.width, (maxY - minY) / size.height) * margin,
  };
}

export function toMap(view: Viewport, size: Size, pixel: Point): Point {
  return {
    x: view.center.x + (pixel.x - size.width / 2) * view.metresPerPixel,
    y: view.center.y - (pixel.y - size.height / 2) * view.metresPerPixel,
  };
}

export function panBy(view: Viewport, pixels: Point): Viewport {
  return {
    ...view,
    center: {
      x: view.center.x - pixels.x * view.metresPerPixel,
      y: view.center.y + pixels.y * view.metresPerPixel,
    },
  };
}

/** Zooms so that the map point under the given pixel stays under it. */
export function zoomAt(view: Viewport, size: Size, pixel: Point, factor: number): Viewport {
  const metresPerPixel = Math.min(
    MAX_METRES_PER_PIXEL,
    Math.max(MIN_METRES_PER_PIXEL, view.metresPerPixel * factor),
  );
  const anchor = toMap(view, size, pixel);
  return {
    metresPerPixel,
    center: {
      x: anchor.x - (pixel.x - size.width / 2) * metresPerPixel,
      y: anchor.y + (pixel.y - size.height / 2) * metresPerPixel,
    },
  };
}

/** An SVG viewBox for content drawn with y negated, so that north is up. */
export function viewBoxOf(view: Viewport, size: Size) {
  const width = size.width * view.metresPerPixel;
  const height = size.height * view.metresPerPixel;
  return `${view.center.x - width / 2} ${-view.center.y - height / 2} ${width} ${height}`;
}
