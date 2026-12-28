import { useState } from "react";
import { ChoiceRow } from "../controls/ChoiceRow.tsx";
import { StatusList } from "../controls/StatusList.tsx";
import { Scene } from "../Scene.tsx";
import { ShiftPanel } from "../shift/ShiftPanel.tsx";
import { useSounds } from "../sound/useSounds.ts";
import { formatDuration } from "../taxi/eta.ts";
import { useViewSwitches } from "../view/useViewSwitches.ts";
import { ViewControls } from "../view/ViewControls.tsx";
import { useReplay } from "./useReplay.ts";

const SPEEDS = [1, 2, 4, 8];

/** Plays a recorded session back. Nothing here talks to the server but the fetch of the file. */
export function ReplayPage({ address }: { address: string }) {
  const replay = useReplay(address);
  const view = useViewSwitches();
  const { frame, map } = replay;
  const [selected, setSelected] = useState(1);
  const taxi = frame?.taxis.find((other) => other.id === selected) ?? frame?.taxis[0];
  useSounds(view.sound && replay.playing, taxi?.car ?? null, frame?.shift ?? IDLE);

  return (
    <main data-theme={view.night ? "night" : "day"}>
      {map && frame && (
        <Scene
          roadMap={map}
          message={frame}
          selected={taxi?.id ?? selected}
          night={view.night}
          following={view.following}
          onLetGo={view.letGo}
          now={replay.now}
        />
      )}
      <aside className="panel">
        <h1>Steady Taxi</h1>
        <p className="hint">A recorded session.</p>
        {frame && frame.taxis.length > 1 && taxi && (
          <ChoiceRow
            title="Taxi"
            options={frame.taxis.map(({ id }) => ({ value: String(id), label: `Taxi ${id}` }))}
            chosen={String(taxi.id)}
            onChoose={(id) => setSelected(Number(id))}
          />
        )}
        {taxi?.car && <StatusList car={taxi.car} eta={taxi.eta} now={replay.now} />}
        {replay.error && (
          <p className="error" role="alert">
            {replay.error}
          </p>
        )}
        <p className="hint">
          <a href={location.pathname}>Back to the live taxi</a>
        </p>
      </aside>
      {frame && <ShiftPanel shift={frame.shift} now={replay.now} />}
      <div className="replay-bar">
        <button onClick={() => replay.setPlaying(!replay.playing)}>
          {replay.playing ? "Pause" : "Play"}
        </button>
        <input
          type="range"
          aria-label="Position in the recording"
          min={0}
          max={replay.duration}
          value={replay.time}
          onChange={(event) => replay.seek(Number(event.target.value))}
        />
        <span>
          {formatDuration(replay.time / 1000)} / {formatDuration(replay.duration / 1000)}
        </span>
        <div role="radiogroup" aria-label="Playback speed">
          {SPEEDS.map((speed) => (
            <button
              key={speed}
              role="radio"
              aria-checked={speed === replay.speed}
              onClick={() => replay.setSpeed(speed)}
            >
              {speed}×
            </button>
          ))}
        </div>
      </div>
      <ViewControls toggles={view.toggles(taxi?.car?.localization === "initialized")} />
    </main>
  );
}

const IDLE = {
  running: false,
  zoneRadius: 0,
  boarding: [],
  rides: [],
  earnings: 0,
  delivered: 0,
  missed: 0,
  lastEvent: null,
};
