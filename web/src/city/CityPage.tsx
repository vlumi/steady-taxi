import { useState } from "react";
import { gameLink, startRecording, stopRecording, useRoadMap, useStream } from "../api.ts";
import { summaryOf } from "../controls/StatusList.tsx";
import { RecordingLinks } from "../replay/RecordingLinks.tsx";
import { phaseSecondsLeft } from "../round/phase.ts";
import { RoundControls } from "../round/RoundControls.tsx";
import { Scoreboard } from "../round/Scoreboard.tsx";
import { Scene } from "../Scene.tsx";
import { ShiftPanel } from "../shift/ShiftPanel.tsx";
import { useViewSwitches } from "../view/useViewSwitches.ts";
import { ViewControls } from "../view/ViewControls.tsx";
import { WorldSettings } from "../world/WorldSettings.tsx";
import { Invitation } from "../game/Invitation.tsx";
import { CitySettingsForm } from "./CitySettingsForm.tsx";

const NO_TAXI = 0;

/** The city's own page: everything that goes on in it and the settings it runs by, but no taxi to drive. */
export function CityPage() {
  const [error, setError] = useState<string | null>(null);
  const view = useViewSwitches();
  const message = useStream();
  const { city, clock, taxis, round, shift, footfall, signals, traffic, recording } = message;
  const roadMap = useRoadMap(city.startedAt);
  const connected = city.startedAt !== 0;

  const run = (action: () => Promise<void>) => {
    action().then(
      () => setError(null),
      (cause: Error) => setError(cause.message),
    );
  };

  return (
    <main data-theme={view.night ? "night" : "day"}>
      {roadMap && (
        <Scene
          key={city.startedAt}
          roadMap={roadMap}
          message={message}
          now={clock.now}
          selected={NO_TAXI}
          night={view.night}
          following={false}
          onLetGo={view.letGo}
        />
      )}
      <aside className="panel">
        <h1>{city.name || "Steady Taxi"}: the city</h1>
        {city.restarting || !connected ? (
          <p className="hint">
            {city.restarting ? "The city is starting again…" : "Waiting for the city…"}
          </p>
        ) : (
          <>
            <dl>
              {taxis.map(({ id, car, dispatched }) => (
                <div key={id} className="taxi-row">
                  <dt>Taxi {id}</dt>
                  <dd>
                    {car ? summaryOf(car) : "not connected"}
                    {dispatched && ", dispatcher's"}
                  </dd>
                </div>
              ))}
            </dl>
            <RoundControls
              round={round}
              secondsLeft={phaseSecondsLeft(round, clock.now, clock.scale)}
              run={run}
            />
            <WorldSettings
              traffic={traffic}
              footfall={footfall}
              signalsEnabled={signals.length > 0}
              hasLights={roadMap !== null && roadMap.trafficLights.length > 0}
              run={run}
            />
            <details>
              <summary>What the cars start with</summary>
              <CitySettingsForm
                key={JSON.stringify(city.settings)}
                settings={city.settings}
                run={run}
              />
            </details>
            <RecordingLinks recording={recording} />
            <Invitation />
          </>
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <p className="hint">
          <a href={gameLink()}>Drive a taxi</a>
        </p>
      </aside>
      {connected && (
        <ShiftPanel shift={shift} now={clock.now} timeScale={clock.scale}>
          <Scoreboard round={round} shift={shift} />
        </ShiftPanel>
      )}
      <ViewControls
        toggles={[
          ...view.toggles(false),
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
