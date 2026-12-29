import type { Point, Pose } from "@steady-taxi/protocol";
import { useState } from "react";
import { startRecording, stopRecording, useRoadMap, useStream } from "./api.ts";
import { ControlPanel } from "./controls/ControlPanel.tsx";
import { TOOLS, type Tool } from "./controls/tools.ts";
import { GoalMarker, WaypointMarker } from "./map/markers.tsx";
import { useLanePreview } from "./map/useLanePreview.ts";
import { RecordingLinks } from "./replay/RecordingLinks.tsx";
import { phaseSecondsLeft } from "./round/phase.ts";
import { JoinForm, PlayerPanel } from "./round/PlayerPanel.tsx";
import { Scoreboard } from "./round/Scoreboard.tsx";
import { usePlayer } from "./round/usePlayer.ts";
import { Scene } from "./Scene.tsx";
import { ShiftPanel } from "./shift/ShiftPanel.tsx";
import { useSounds } from "./sound/useSounds.ts";
import { TaxiMarker } from "./taxi/TaxiMarker.tsx";
import { useViewSwitches } from "./view/useViewSwitches.ts";
import { ViewControls } from "./view/ViewControls.tsx";
import { ParkedCarMarker, PedestrianMarker } from "./world/ObjectMarkers.tsx";

/** The sandbox itself: the live taxi and the tools that act on it. */
export function LivePage() {
  const [error, setError] = useState<string | null>(null);
  const [picked, setPicked] = useState<Tool>("destination");
  const [pointer, setPointer] = useState<Point | null>(null);
  const [selected, setSelected] = useState(1);
  const view = useViewSwitches();
  const message = useStream();
  const { city, clock, taxis, round, shift, objects, recording } = message;
  const { player, lastName, join, leave } = usePlayer(round, city);
  const mine = taxis.filter((other) => player?.taxis.includes(other.id));
  const secondsLeft = phaseSecondsLeft(round, clock.now, clock.scale);
  const roadMap = useRoadMap(city.startedAt);
  const taxi = mine.find((other) => other.id === selected) ?? mine[0] ?? null;
  const car = taxi?.car ?? null;
  const plan = taxi?.plan ?? null;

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
          key={city.startedAt}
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
        fleet={mine.map((other) => other.id)}
        taxi={taxi}
        lobby={
          player ? (
            <PlayerPanel
              player={player}
              round={round}
              taxis={taxis}
              secondsLeft={secondsLeft}
              leave={leave}
              run={run}
            />
          ) : (
            city.startedAt !== 0 && <JoinForm lastName={lastName} join={join} run={run} />
          )
        }
        timeScale={clock.scale}
        shiftRunning={shift.running}
        onPickTaxi={setSelected}
        obstacles={objects.filter((object) => object.placed).length}
        tool={tool}
        onPick={setPicked}
        run={run}
        error={error}
      >
        <RecordingLinks recording={recording} />
      </ControlPanel>
      <ShiftPanel shift={shift} now={clock.now} timeScale={clock.scale}>
        <Scoreboard round={round} shift={shift} />
      </ShiftPanel>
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
