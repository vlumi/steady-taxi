import type { CarState, ShiftState } from "@steady-taxi/protocol";
import { useEffect, useState } from "react";
import { createSounds, type Sounds } from "./sounds.ts";

const INDICATOR_TICK_MS = 350;

/** Plays the indicator's tick and the shift's chimes while enabled. */
export function useSounds(enabled: boolean, car: CarState | null, shift: ShiftState) {
  const [sounds, setSounds] = useState<Sounds | null>(null);

  useEffect(() => {
    if (!enabled) return;
    const created = createSounds();
    setSounds(created);
    return () => {
      setSounds(null);
      created.close();
    };
  }, [enabled]);

  const indicating = car !== null && (car.indicators !== "none" || car.hazardLights);
  useEffect(() => {
    if (!sounds || !indicating) return;
    const timer = setInterval(sounds.tick, INDICATOR_TICK_MS);
    return () => clearInterval(timer);
  }, [sounds, indicating]);

  const news = shift.lastEvent?.text;
  const newsAt = shift.lastEvent?.at;
  useEffect(() => {
    if (!sounds || !news) return;
    if (news.startsWith("Delivered")) sounds.coin();
    else if (news.startsWith("Passenger aboard")) sounds.chime();
  }, [sounds, news, newsAt]);
}
