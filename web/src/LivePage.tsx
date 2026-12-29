import type { Point, Pose, RoadMap } from "@steady-taxi/protocol";
import { useEffect, useState } from "react";
import { fetchRoadMap, startRecording, stopRecording, useStream } from "./api.ts";
import { ControlPanel } from "./controls/ControlPanel.tsx";
import { TOOLS, type Tool } from "./controls/tools.ts";
import { GoalMarker, WaypointMarker } from "./map/markers.tsx";
import { useLanePreview } from "./map/useLanePreview.ts";
import { RecordingLinks } from "./replay/RecordingLinks.tsx";
import { Scene } from "./Scene.tsx";
import { ShiftPanel } from "./shift/ShiftPanel.tsx";
import { useSounds } from "./sound/useSounds.ts";
import { TaxiMarker } from "./taxi/TaxiMarker.tsx";
import { useViewSwitches } from "./view/useViewSwitches.ts";
import { ViewControls } from "./view/ViewControls.tsx";
import { ParkedCarMarker, PedestrianMarker } from "./world/ObjectMarkers.tsx";

/** The sandbox itself: the live taxi and the tools that act on it. */
export function LivePage() {
  const [roadMap, setRoadMap] = useState<RoadMap | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [picked, setPicked] = useState<Tool>("destination");
  const [pointer, setPointer] = useState<Point | null>(null);
  const [selected, setSelected] = useState(1);
  const view = useViewSwitches();
  const message = useStream();
  const { clock, taxis, shift, objects, footfall, signals, traffic, recording } = message;
  const taxi = taxis.find((other) => other.id === selected) ?? taxis[0] ?? null;
  const car = taxi?.car ?? null;
  const plan = taxi?.plan ?? null;

  useEffect(() => {
    fetchRoadMap().then(setRoadMap, (cause: Error) => setError(cause.message));
  }, []);

  const placed = car?.localization === "initialized";
  const tool =
    car && TOOLS[picked].unavailable(car, plan, shift.running) === null
      ? picked
      : placed
        ? "destination"
        : "place";
  const preview = useLanePreview(car ? pointer : null);
  useSounds(view.sound, car, shift);

  const run = (action: () => Promise<void>) => {
    action().then(
      () => setError(null),
      (cause: Error) => setError(cause.message),
    );
  };

  const onClick = (point: Point) => {
    if (!taxi || !car) return;
    run(async () => {
      await TOOLS[tool].click(point, taxi.id);
      if (tool === "place") setPicked("destination");
    });
  };

  return (
    <main data-theme={view.night ? "night" : "day"}>
      {roadMap && (
        <Scene
          roadMap={roadMap}
          message={message}
          now={clock.now}
          selected={taxi?.id ?? selected}
          night={view.night}
          following={view.following}
          onLetGo={view.letGo}
          onClick={onClick}
          onHover={setPointer}
        >
          {preview && pointer && <Preview tool={tool} lanePose={preview} pointer={pointer} />}
        </Scene>
      )}
      <ControlPanel
        fleet={taxis.map((other) => other.id)}
        taxi={taxi}
        timeScale={clock.scale}
        shiftRunning={shift.running}
        onPickTaxi={setSelected}
        obstacles={objects.filter((object) => object.placed).length}
        footfall={footfall}
        traffic={traffic}
        signalsEnabled={signals.length > 0}
        tool={tool}
        onPick={setPicked}
        run={run}
        error={error}
      >
        <RecordingLinks recording={recording} />
      </ControlPanel>
      {car && <ShiftPanel shift={shift} run={run} now={clock.now} timeScale={clock.scale} />}
      <ViewControls
        toggles={[
          ...view.toggles(placed),
          {
            label: recording ? "Recording" : "Record",
            pressed: recording !== null,
            onToggle: () => run(recording ? stopRecording : startRecording),
          },
        ]}
      />
    </main>
  );
}

/** What the selected tool would put down: on the lane for the taxi's tools, under the pointer for the world's. */
function Preview({ tool, lanePose, pointer }: { tool: Tool; lanePose: Pose; pointer: Point }) {
  const exact = { ...lanePose, ...pointer };
  switch (tool) {
    case "place":
      return <TaxiMarker pose={lanePose} ghost />;
    case "destination":
      return <GoalMarker pose={lanePose} ghost />;
    case "waypoint":
      return <WaypointMarker pose={lanePose} ghost />;
    case "parkedCar":
      return <ParkedCarMarker pose={exact} ghost />;
    case "pedestrian":
      return <PedestrianMarker pose={exact} ghost />;
    case "remove":
      return null;
  }
}
