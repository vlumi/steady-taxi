import type { Point, RoadMap } from "@steady-taxi/protocol";
import { useEffect, useMemo, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { CrossingLayer } from "./CrossingLayer.tsx";
import { LaneLineLayer, LaneletLayer } from "./LaneletLayer.tsx";
import { MapScale } from "./scale.ts";
import { SpeedLegend, SpeedZoneLayer } from "./SpeedZones.tsx";
import { speedZonesOf } from "./speedZones.ts";
import { StopLineLayer } from "./StopLineLayer.tsx";
import { useElementSize } from "./useElementSize.ts";
import { fitTo, panBy, toMap, viewBoxOf, zoomAt, type Viewport } from "./viewport.ts";

const DRAG_THRESHOLD_PX = 4;
const ZOOM_PER_WHEEL_PIXEL = 1.0015;
/** Following starts at least this close in. */
const FOLLOW_METRES_PER_PIXEL = 0.3;

type Props = {
  roadMap: RoadMap;
  routeLanelets: number[];
  onClick: (point: Point) => void;
  onHover: (point: Point | null) => void;
  /** A point to keep in the middle of the view, and what to call when the user drags away from it. */
  follow: Point | null;
  onLetGo: () => void;
  children?: ReactNode;
};

export function MapView({
  roadMap,
  routeLanelets,
  onClick,
  onHover,
  follow,
  onLetGo,
  children,
}: Props) {
  const [ref, size] = useElementSize<SVGSVGElement>();
  const [freeView, setView] = useState<Viewport | null>(null);
  const view = freeView && follow ? { ...freeView, center: follow } : freeView;
  const drag = useRef<{ last: Point; travelled: number } | null>(null);

  useEffect(() => {
    if (size && !freeView) {
      setView(
        fitTo(
          roadMap.lanelets.flatMap((lanelet) => [...lanelet.left, ...lanelet.right]),
          size,
        ),
      );
    }
  }, [roadMap, size, freeView]);

  const following = follow !== null;
  useEffect(() => {
    if (following) {
      setView(
        (v) => v && { ...v, metresPerPixel: Math.min(v.metresPerPixel, FOLLOW_METRES_PER_PIXEL) },
      );
    }
  }, [following]);

  useEffect(() => {
    const svg = ref.current;
    if (!svg || !size) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const pixel = pixelOf(event, svg);
      setView((v) => v && zoomAt(v, size, pixel, ZOOM_PER_WHEEL_PIXEL ** event.deltaY));
    };
    svg.addEventListener("wheel", onWheel, { passive: false });
    return () => svg.removeEventListener("wheel", onWheel);
  }, [ref, size]);

  const route = useMemo(() => {
    const onRoute = new Set(routeLanelets);
    return roadMap.lanelets.filter((lanelet) => onRoute.has(lanelet.id));
  }, [roadMap, routeLanelets]);

  const speedZones = useMemo(() => speedZonesOf(roadMap.lanelets), [roadMap]);

  const onPointerDown = (event: PointerEvent<SVGSVGElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { last: { x: event.clientX, y: event.clientY }, travelled: 0 };
  };

  const onPointerMove = (event: PointerEvent<SVGSVGElement>) => {
    if (!drag.current) {
      if (view && size) onHover(toMap(view, size, pixelOf(event, event.currentTarget)));
      return;
    }
    const delta = {
      x: event.clientX - drag.current.last.x,
      y: event.clientY - drag.current.last.y,
    };
    drag.current.last = { x: event.clientX, y: event.clientY };
    drag.current.travelled += Math.hypot(delta.x, delta.y);
    if (follow) {
      if (drag.current.travelled < DRAG_THRESHOLD_PX) return;
      setView((v) => v && { ...v, center: follow });
      onLetGo();
    }
    setView((v) => v && panBy(v, delta));
  };

  const onPointerUp = (event: PointerEvent<SVGSVGElement>) => {
    const wasClick = drag.current && drag.current.travelled < DRAG_THRESHOLD_PX;
    drag.current = null;
    if (wasClick && view && size) onClick(toMap(view, size, pixelOf(event, event.currentTarget)));
  };

  return (
    <>
      <svg
        ref={ref}
        className="map"
        viewBox={view && size ? viewBoxOf(view, size) : undefined}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerLeave={() => onHover(null)}
      >
        {view && (
          <>
            <LaneletLayer lanelets={roadMap.lanelets} className="lanes" />
            <SpeedZoneLayer lanelets={roadMap.lanelets} zones={speedZones} />
            <LaneLineLayer lanelets={roadMap.lanelets} />
            <CrossingLayer crossings={roadMap.crossings} />
            <LaneletLayer lanelets={route} className="route" />
            <MapScale value={view.metresPerPixel}>
              <StopLineLayer stopLines={roadMap.stopLines} />
              {children}
            </MapScale>
          </>
        )}
      </svg>
      <SpeedLegend zones={speedZones} />
    </>
  );
}

function pixelOf(event: { clientX: number; clientY: number }, element: Element): Point {
  const box = element.getBoundingClientRect();
  return { x: event.clientX - box.left, y: event.clientY - box.top };
}
