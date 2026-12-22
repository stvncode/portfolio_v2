"use client";

import { type Dispatch, lazy, type SetStateAction, Suspense } from "react";
import { Batched } from "@/components/town/kit/batched";
import { RELEASES } from "@/data/museum";
import { type Tier, TIERS } from "@/lib/museum/quality";
import { Hall } from "../rooms/hall";
import { Wing } from "../rooms/wing";
import { CameraRig } from "./camera-rig";
import { Floor } from "./floor";
import { Lighting } from "./lighting";
import { Player } from "./player";
import { Quality } from "./quality";
import { Shafts } from "./shafts";
import { WalkMarker } from "./walk-marker";

/** Bloom ships in its own chunk, fetched only on tiers that use it. */
const Effects = lazy(() => import("./effects"));

interface SceneProps {
  tier: Tier;
  /** The tier the device started on. */
  startTier: Tier;
  setTier: Dispatch<SetStateAction<Tier>>;
  /** True once the first frame is up: the quality watch starts then. */
  ready: boolean;
}

/** The museum's 3D world. */
export function Scene({ tier, startTier, setTier, ready }: SceneProps) {
  const quality = TIERS[tier];
  return (
    <>
      {/* The player moves first, so the camera follows where you are this frame. */}
      <Player />
      <CameraRig />
      <Lighting />
      <Floor reflections={quality.reflector} />
      <WalkMarker />
      <Batched>
        <Hall />
        {RELEASES.map((release) => (
          <Wing key={release} release={release} />
        ))}
      </Batched>
      <Shafts share={quality.shafts} sparkles={quality.sparkles} />
      {quality.bloom && (
        <Suspense fallback={null}>
          <Effects />
        </Suspense>
      )}
      {ready && <Quality start={startTier} setTier={setTier} />}
    </>
  );
}
