import { useState } from "react";

/** The switches every page shares: follow the taxi, night look, sound. */
export function useViewSwitches() {
  const [following, setFollowing] = useState(false);
  const [night, setNight] = useState(true);
  const [sound, setSound] = useState(false);

  const toggles = (taxiPlaced: boolean) => [
    ...(taxiPlaced
      ? [{ label: "Follow the taxi", pressed: following, onToggle: () => setFollowing(!following) }]
      : []),
    { label: "Night", pressed: night, onToggle: () => setNight(!night) },
    { label: "Sound", pressed: sound, onToggle: () => setSound(!sound) },
  ];

  return { following, night, sound, letGo: () => setFollowing(false), toggles };
}
