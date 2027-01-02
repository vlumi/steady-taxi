import { gameId } from "./api.ts";
import { CityPage } from "./city/CityPage.tsx";
import { GameGate } from "./game/GameGate.tsx";
import { HomePage } from "./home/HomePage.tsx";
import { LivePage } from "./LivePage.tsx";
import { ReplayPage } from "./replay/ReplayPage.tsx";

/**
 * `?replay=<address of a recording>` plays that recording back. `?game=<id>` is a game:
 * the page a taxi is driven from, or with `&city` its city's own page. With neither, the
 * page is where games are made and joined.
 */
export function App() {
  const query = new URLSearchParams(location.search);
  const recording = query.get("replay");
  if (recording) return <ReplayPage address={recording} />;
  if (!gameId) return <HomePage />;
  return <GameGate id={gameId}>{query.has("city") ? <CityPage /> : <LivePage />}</GameGate>;
}
