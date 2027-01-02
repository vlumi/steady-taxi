import { useEffect, useState } from "react";
import { fetchRecordings, gameId, recordingPath } from "../api.ts";

const SHOWN = 5;

/** Links to play back the latest recordings; the list is read again whenever recording stops. */
export function RecordingLinks({ recording }: { recording: string | null }) {
  const [names, setNames] = useState<string[]>([]);

  useEffect(() => {
    if (recording === null) fetchRecordings().then(setNames, () => setNames([]));
  }, [recording]);

  if (names.length === 0) return null;
  return (
    <details>
      <summary>Recordings</summary>
      <ul className="recordings">
        {names.slice(0, SHOWN).map((name) => (
          <li key={name}>
            <a href={`?game=${gameId}&replay=${encodeURIComponent(recordingPath(name))}`}>{name}</a>
          </li>
        ))}
      </ul>
    </details>
  );
}
