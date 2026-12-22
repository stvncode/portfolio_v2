"use client";

import { PerformanceMonitor } from "@react-three/drei";
import { type Dispatch, type SetStateAction, useEffect, useState } from "react";
import { frameRateBounds, stepTier, type Tier } from "@/lib/museum/quality";

interface QualityProps {
  /** The tier the device started on. */
  start: Tier;
  setTier: Dispatch<SetStateAction<Tier>>;
}

/** The first frames are full of shader and texture work, so the watching starts a little later. */
const SETTLE_MS = 2000;
/** After this many swings between tiers, it settles on the lowest for good. */
const FLIPFLOPS = 3;

/**
 * Watches the frame rate and moves the quality tier down when the device
 * struggles, or one step up when it has room. Mount it once the museum is ready.
 */
export function Quality({ start, setTier }: QualityProps) {
  const [settled, setSettled] = useState(false);
  const [visible, setVisible] = useState(() => !document.hidden);
  const [lockedLow, setLockedLow] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(true), SETTLE_MS);
    return () => window.clearTimeout(timer);
  }, []);

  // A hidden tab stops drawing; remounting the monitor when it comes back starts a fresh sample.
  useEffect(() => {
    const handleVisibility = () => setVisible(!document.hidden);
    document.addEventListener("visibilitychange", handleVisibility);
    return () => document.removeEventListener("visibilitychange", handleVisibility);
  }, []);

  if (!settled || !visible || lockedLow) return null;
  return (
    <PerformanceMonitor
      bounds={() => frameRateBounds(start)}
      flipflops={FLIPFLOPS}
      onDecline={() => setTier((tier) => stepTier(tier, -1, start))}
      onIncline={() => setTier((tier) => stepTier(tier, 1, start))}
      onFallback={() => {
        setLockedLow(true);
        setTier(0);
      }}
    />
  );
}
