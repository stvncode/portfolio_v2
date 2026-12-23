"use client";

import { useCallback, useEffect, useState } from "react";
import type { Soundscape } from "./sound/soundscape";

const KEY = "museum-muted";

/** Whether the museum is silent, and a switch for it. The choice is kept for the next visit. */
export function useMuted(sound: Soundscape): [boolean, () => void] {
  const [muted, setMuted] = useState(() => localStorage.getItem(KEY) === "yes");
  useEffect(() => sound.setMuted(muted), [sound, muted]);
  const toggle = useCallback(() => {
    localStorage.setItem(KEY, muted ? "no" : "yes");
    setMuted(!muted);
  }, [muted]);
  return [muted, toggle];
}
