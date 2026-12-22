"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { type Dispatch, lazy, type SetStateAction, Suspense, useEffect, useRef } from "react";
import type { View } from "@/lib/museum/plan";
import { type Tier, TIERS } from "@/lib/museum/quality";
import { useMuseum } from "../museum-context";
import { Visitors } from "../people/visitors";
import { BAKED_ROOMS } from "../render/manifest";
import { Sky } from "../render/sky";
import { useWorld, WorldProvider } from "../render/world";
import { Room } from "../rooms/room";
import { CameraRig } from "./camera-rig";
import { Exposure } from "./exposure";
import { FloorTaps } from "./floor-taps";
import { MirrorPass } from "./mirror-pass";
import { Player } from "./player";
import { Quality } from "./quality";
import { Sun } from "./sun";
import { WalkMarker } from "./walk-marker";

/** The post-processing chain ships in its own chunk, fetched only on tiers that use it. */
const Effects = lazy(() => import("./effects"));

const WINGS = BAKED_ROOMS.filter((room) => room !== "hall");

interface SceneProps {
  tier: Tier;
  /** The tier the device started on. Texture sizes and hair stay as it chose them. */
  startTier: Tier;
  setTier: Dispatch<SetStateAction<Tier>>;
  /** True once the cover has lifted: the wings and the visitors stream in, and the quality watch starts. */
  ready: boolean;
  onReady: () => void;
  /** A fixed camera from the plan's reference views, instead of you. */
  view?: View;
}

/**
 * The museum's 3D world. The hall, you and the light are loaded behind the cover; the open wings and the
 * visitors stream in once it lifts.
 */
export function Scene({ tier, startTier, setTier, ready, onReady, view }: SceneProps) {
  const quality = TIERS[tier];
  const { smallTextures: small, post: softHair } = TIERS[startTier];
  return (
    <WorldProvider>
      <Suspense fallback={null}>
        {/* You move first, then the camera follows, then the mirror renders from where the camera is now. */}
        {!view && <Player small={small} softHair={softHair} />}
        <CameraRig view={view} />
        <Exposure />
        <Sun shadows={TIERS[startTier].post} />
        <MirrorPass enabled={quality.mirror} />
        <Sky />
        <Room id="hall" small={small} anisotropy={quality.anisotropy} />
        <FloorTaps />
        {!view && <WalkMarker />}
        <Ready onReady={onReady} />
      </Suspense>
      {ready &&
        WINGS.map((wing) => (
          <Suspense key={wing} fallback={null}>
            <Room id={wing} small={small} anisotropy={quality.anisotropy} />
          </Suspense>
        ))}
      {ready && (
        <Suspense fallback={null}>
          <Visitors count={quality.visitors} small={small} softHair={softHair} />
        </Suspense>
      )}
      {quality.post && (
        <Suspense fallback={null}>
          <Effects ao={quality.ao} />
        </Suspense>
      )}
      {ready && <Quality start={startTier} tier={tier} setTier={setTier} />}
      {process.env.NODE_ENV === "development" && <DevHandle view={view} />}
    </WorldProvider>
  );
}

/** Waits for the first full light capture, compiles the scene's shaders, then lifts the cover, so nothing pops or stutters. */
function Ready({ onReady }: { onReady: () => void }) {
  const { lighting } = useWorld();
  const done = useRef(false);

  useFrame(({ gl, scene, camera }) => {
    if (done.current || !lighting.settled) return;
    done.current = true;
    gl.compile(scene, camera);
    onReady();
  });

  return null;
}

/** In development, `window.__museum` exposes the renderer, scene, your state and the fixed view to the browser console and test scripts. */
function DevHandle({ view }: { view?: View }) {
  const state = useThree();
  const museum = useMuseum();
  const world = useWorld();

  useEffect(() => {
    Object.assign(window, { __museum: { ...state, museum, world, view } });
  }, [state, museum, world, view]);

  return null;
}
