import type { MapInfo } from "@steady-taxi/protocol";
import { useEffect, useState } from "react";
import { fetchMaps } from "../api.ts";

/** The maps in the library to pick from; one with problems says what they are and cannot be picked. */
export function MapChoice({
  chosen,
  onChoose,
}: {
  chosen: string;
  onChoose: (map: string) => void;
}) {
  const [maps, setMaps] = useState<MapInfo[]>([]);

  useEffect(() => {
    fetchMaps().then(setMaps, () => setMaps([]));
  }, []);

  return (
    <section>
      <h2>Map</h2>
      <ul className="maps" role="radiogroup" aria-label="Map">
        {maps.map((map) => (
          <li key={map.name}>
            <button
              role="radio"
              aria-checked={map.name === chosen}
              disabled={map.problems.length > 0}
              onClick={() => onChoose(map.name)}
            >
              {map.title}
              <small>{describe(map)}</small>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function describe({ present, summary, problems }: MapInfo) {
  if (problems.length > 0) return problems.join("; ");
  if (!present || !summary) return "made ready when first chosen";
  const { lanes, junctionLanes, trafficLights, crossings } = summary;
  return `${lanes - junctionLanes} road lanes, ${trafficLights} lights, ${crossings} crossings`;
}
