import { CityPage } from "./city/CityPage.tsx";
import { LivePage } from "./LivePage.tsx";
import { ReplayPage } from "./replay/ReplayPage.tsx";

/**
 * `?replay=<address of a recording>` plays that recording back and `?city` is the city's
 * own page; otherwise the page is the one a taxi is driven from.
 */
export function App() {
  const query = new URLSearchParams(location.search);
  const recording = query.get("replay");
  if (recording) return <ReplayPage address={recording} />;
  return query.has("city") ? <CityPage /> : <LivePage />;
}
