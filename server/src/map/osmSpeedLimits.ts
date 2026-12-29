const SPEED_LIMIT_TAG = /(<tag k=(['"])speed_limit\2 v=(['"]))([\d.]+)/g;

/** How the map's speed limits are raised: multiplied by a factor, and never below a floor. */
export type SpeedLimits = { factor: number; atLeast: number };

export const AS_MAPPED: SpeedLimits = { factor: 1, atLeast: 0 };

/** The file with every speed limit raised and rounded to a whole number. */
export function withSpeedLimits(xml: string, { factor, atLeast }: SpeedLimits) {
  return xml.replace(
    SPEED_LIMIT_TAG,
    (_, opening: string, _keyQuote, _valueQuote, limit: string) =>
      opening + Math.round(Math.max(Number(limit) * factor, atLeast)),
  );
}
