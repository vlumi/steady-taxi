import type { CitySettings } from "@steady-taxi/protocol";
import { useState, type FormEvent } from "react";
import { createGame } from "../api.ts";
import { CitySettingsFields } from "../city/CitySettingsForm.tsx";
import { gameIdIn, recentGames } from "../game/recentGames.ts";

const USUAL: CitySettings = {
  map: "sample-map-planning",
  timeScale: 1,
  speedLimitFactor: 1.67,
  speedLimitFloor: 30,
  addedCrossings: "all",
};

const enter = (id: string) => location.assign(`?game=${id}`);

/** Where a game is made, or entered by its link. */
export function HomePage() {
  const [name, setName] = useState("");
  const [settings, setSettings] = useState(USUAL);
  const [link, setLink] = useState("");
  const [error, setError] = useState<string | null>(null);
  const linked = gameIdIn(link);
  const recent = recentGames();

  const make = (event: FormEvent) => {
    event.preventDefault();
    createGame({ name, settings }).then(
      ({ id }) => enter(id),
      (cause: Error) => setError(cause.message),
    );
  };

  return (
    <main data-theme="night">
      <aside className="panel home">
        <h1>Steady Taxi</h1>
        <form className="join" onSubmit={make}>
          <label>
            A new game, called
            <input value={name} maxLength={40} onChange={(event) => setName(event.target.value)} />
          </label>
          <details>
            <summary>Its city</summary>
            <CitySettingsFields
              draft={settings}
              change={(changes) => setSettings({ ...settings, ...changes })}
            />
          </details>
          <button className="wide primary" disabled={name.trim() === ""}>
            Make the game
          </button>
        </form>
        <form
          className="join"
          onSubmit={(event) => {
            event.preventDefault();
            if (linked) enter(linked);
          }}
        >
          <label>
            Or the link of a game you were invited to
            <input value={link} onChange={(event) => setLink(event.target.value)} />
          </label>
          <button className="wide" disabled={!linked}>
            Join the game
          </button>
        </form>
        {recent.length > 0 && (
          <section>
            <h2>Games this browser has been in</h2>
            <ul className="recordings">
              {recent.map(({ id, name: title }) => (
                <li key={id}>
                  <a href={`?game=${id}`}>{title}</a>
                </li>
              ))}
            </ul>
          </section>
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </aside>
    </main>
  );
}
