"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { type Dispatch, lazy, memo, type SetStateAction, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { ROOMS, type View, WINGS_AT_SPAWN } from "@/lib/museum/plan";
import { type Tier, TIERS } from "@/lib/museum/quality";
import type { RoomId } from "@/lib/museum/space";
import type { Point } from "@/lib/town/pathfinding";
import { useMuseum } from "../museum-context";
import { Crowd } from "../people/crowd";
import { BAKED_ROOMS } from "../render/manifest";
import { OFFSCREEN, Prepared } from "../render/prepared";
import { Sky } from "../render/sky";
import { useWorld, WorldProvider } from "../render/world";
import { Room } from "../rooms/room";
import { CameraRig } from "./camera-rig";
import { Exposure } from "./exposure";
import { FloorTaps } from "./floor-taps";
import { MirrorPass } from "./mirror-pass";
import { Player } from "./player";
import { Quality } from "./quality";
import { SightTaps } from "./sight-taps";
import { Sun } from "./sun";
import { WalkMarker } from "./walk-marker";

/** The post-processing chain ships in its own chunk, fetched only on tiers that use it. */
const Effects = lazy(() => import("./effects"));

/** Wings you look into from the spawn load behind the cover with the hall; the others follow once it lifts. */
const FIRST_WINGS = BAKED_ROOMS.filter((room) => (WINGS_AT_SPAWN as RoomId[]).includes(room));
const LATER_WINGS = BAKED_ROOMS.filter((room) => room !== "hall" && !FIRST_WINGS.includes(room));

interface SceneProps {
  tier: Tier;
  /** The tier the device started on. Texture sizes and hair stay as it chose them. */
  startTier: Tier;
  setTier: Dispatch<SetStateAction<Tier>>;
  /** True once the quality tier has settled and the cover has lifted: the other wings and the people stream in. */
  ready: boolean;
  /** Everything behind the cover has loaded, and its light is next. */
  onLoaded: () => void;
  onReady: () => void;
  /** A fixed camera from the plan's reference views, instead of you. */
  view?: View;
}

/**
 * The museum's 3D world. The hall, the wings you see from the spawn, you and the light are loaded behind the cover;
 * the other wings and the people stream in once it lifts.
 */
export const Scene = memo(function Scene({ tier, startTier, setTier, ready, onLoaded, onReady, view }: SceneProps) {
  const quality = TIERS[tier];
  const { smallTextures: small, post: softHair } = TIERS[startTier];
  const [compiled, setCompiled] = useState(false);
  const markCompiled = useCallback(() => setCompiled(true), []);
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
        {FIRST_WINGS.map((wing) => (
          <Room key={wing} id={wing} small={small} anisotropy={quality.anisotropy} />
        ))}
        <FloorTaps />
        <SightTaps />
        {!view && <WalkMarker />}
        <Ready post={quality.post} onLoaded={onLoaded} onCompiled={markCompiled} />
      </Suspense>
      {ready && <Stream rooms={LATER_WINGS} small={small} anisotropy={quality.anisotropy} post={quality.post} />}
      {ready && (
        <Suspense fallback={null}>
          <Crowd visitors={quality.visitors} small={small} softHair={softHair} post={quality.post} />
        </Suspense>
      )}
      {quality.post && (
        <Suspense fallback={null}>
          <Effects ao={quality.ao} />
        </Suspense>
      )}
      {compiled && !ready && <Quality start={startTier} tier={tier} setTier={setTier} onSettled={onReady} />}
      {process.env.NODE_ENV === "development" && <DevHandle view={view} />}
    </WorldProvider>
  );
});

/**
 * Captures the light once everything beside it has loaded, then compiles the scene's shaders, so nothing pops or
 * stutters once the cover lifts.
 */
function Ready({ post, onLoaded, onCompiled }: { post: boolean; onLoaded: () => void; onCompiled: () => void }) {
  const { lighting } = useWorld();
  const done = useRef(false);

  useEffect(() => {
    onLoaded();
    lighting.invalidate();
  }, [lighting, onLoaded]);

  useFrame(({ gl, scene, camera }) => {
    if (done.current || !lighting.settled) return;
    done.current = true;
    gl.setRenderTarget(post ? OFFSCREEN : null);
    gl.compile(scene, camera);
    gl.setRenderTarget(null);
    onCompiled();
  });

  return null;
}

/**
 * Loads `rooms` one at a time, each time the one whose doorway is nearest to you, so the one you reach first is there.
 * Each shows once it can draw without a hitch.
 */
function Stream({ rooms, small, anisotropy, post }: { rooms: RoomId[]; small: boolean; anisotropy: number; post: boolean }) {
  const { player } = useMuseum();
  const { lighting } = useWorld();
  const relight = useCallback(() => lighting.invalidate(), [lighting]);
  const [started, setStarted] = useState(() => nearestFirst(rooms, player.current).slice(0, 1));
  const onLoad = useCallback(
    (id: RoomId) =>
      setStarted((list) => {
        const [next] = nearestFirst(rooms.filter((room) => !list.includes(room)), player.current);
        return id === list.at(-1) && next ? [...list, next] : list;
      }),
    [rooms, player],
  );

  return (
    <>
      {started.map((id) => (
        <Suspense key={id} fallback={null}>
          <Prepared post={post} onShown={relight}>
            <Room id={id} small={small} anisotropy={anisotropy} />
          </Prepared>
          <Loaded id={id} onLoad={onLoad} />
        </Suspense>
      ))}
    </>
  );
}

/** Calls `onLoad` once everything else in its Suspense boundary has loaded. */
function Loaded({ id, onLoad }: { id: RoomId; onLoad: (id: RoomId) => void }) {
  useEffect(() => onLoad(id), [id, onLoad]);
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

/** `rooms` by how far their doorway is from `at`, nearest first. */
function nearestFirst(rooms: RoomId[], at: Point): RoomId[] {
  const distance = (id: RoomId) => Math.hypot(ROOMS[id].door.x - at.x, ROOMS[id].door.z - at.z);
  return [...rooms].sort((a, b) => distance(a) - distance(b));
}
