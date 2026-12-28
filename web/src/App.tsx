import { LivePage } from "./LivePage.tsx";
import { ReplayPage } from "./replay/ReplayPage.tsx";

/** `?replay=<address of a recording>` plays that recording back; otherwise the page is live. */
export function App() {
  const recording = new URLSearchParams(location.search).get("replay");
  return recording ? <ReplayPage address={recording} /> : <LivePage />;
}
