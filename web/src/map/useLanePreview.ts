import type { Point, Pose } from "@steady-taxi/protocol";
import { useEffect, useState } from "react";
import { fetchLanePose } from "../api.ts";

/** The lane pose under the pointer, as the server would snap a click there. */
export function useLanePreview(pointer: Point | null): Pose | null {
  const [preview, setPreview] = useState<Pose | null>(null);

  useEffect(() => {
    if (!pointer) {
      setPreview(null);
      return;
    }
    const request = new AbortController();
    fetchLanePose(pointer, request.signal).then(setPreview, () => {});
    return () => request.abort();
  }, [pointer]);

  return preview;
}
