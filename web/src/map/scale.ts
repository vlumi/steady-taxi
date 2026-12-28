import { createContext, useContext } from "react";

export const MapScale = createContext(1);

/** How many metres a length of this many screen pixels covers at the current zoom. */
export function useMetresFor(pixels: number) {
  return pixels * useContext(MapScale);
}
