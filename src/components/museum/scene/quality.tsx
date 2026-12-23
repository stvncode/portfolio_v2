"use client";

import { useFrame } from "@react-three/fiber";
import { type Dispatch, type SetStateAction, useRef } from "react";
import { stepTier, struggling, type Tier } from "@/lib/museum/quality";

interface QualityProps {
  /** The tier the device started on. */
  start: Tier;
  tier: Tier;
  setTier: Dispatch<SetStateAction<Tier>>;
  /** Called once the tier holds. It doesn't change after that. */
  onSettled: () => void;
}

/** Frames left out after the start and after each step down: uploads, new buffers and shaders make them slow. */
const WARM_UP = 10;
/** Frames timed on a tier before it is kept. A tier that is too much is dropped as soon as that is clear. */
const SAMPLE = 40;

/**
 * Settles the quality tier while the cover is still up: times a few frames on the current tier and steps down while
 * the device struggles with it. Once a tier holds, or the lowest is reached, it calls `onSettled` and stops watching,
 * so the tier, the pixel ratio and the shaders never change during the visit.
 */
export function Quality({ start, tier, setTier, onSettled }: QualityProps) {
  const frames = useRef<number[]>([]);
  const settled = useRef(false);

  useFrame((_, delta) => {
    if (settled.current) return;
    frames.current.push(delta * 1000);
    const timed = frames.current.slice(WARM_UP);
    const tooMuch = struggling(timed, SAMPLE);
    if (!tooMuch && timed.length < SAMPLE) return;
    const next = tooMuch ? stepTier(tier, -1, start) : tier;
    frames.current = [];
    if (next !== tier) {
      setTier(next);
      return;
    }
    settled.current = true;
    onSettled();
  });

  return null;
}
