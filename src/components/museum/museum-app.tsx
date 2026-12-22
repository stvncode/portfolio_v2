"use client";

import { Canvas, useThree } from "@react-three/fiber";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ClickMark, PlayerState, WalkTarget } from "@/components/town/town-context";
import { useTownKeys } from "@/components/town/use-town-keys";
import { initialTier, TIERS } from "@/lib/museum/quality";
import { type RoomId, roomAt, toWorld } from "@/lib/museum/space";
import { buildWalkGrid, findPath, type Point, type WalkGrid } from "@/lib/town/pathfinding";
import { BOUNDS, CLOSED_WINGS, OBSTACLES, PLAYER_RADIUS, ROOMS, SPAWN } from "./floor-plan";
import { MuseumContext, type MuseumControls } from "./museum-context";
import { Scene } from "./scene/scene";

/** Path grid resolution, in metres. */
const GRID_CELL = 0.5;
/** A little extra room so paths don't scrape walls. */
const GRID_CLEARANCE = 0.1;
/** A tap inside a closed wing walks you this far short of its rope. */
const ROPE_STANDOFF = 1.2;
const NEAR = 0.1;
const FAR = 140;
const NO_KEY_ACTIONS = { onEscape() {}, onEnter() {}, onMove() {} };

export default function MuseumApp() {
  const player = useRef<PlayerState>({ x: SPAWN.x, z: SPAWN.z, heading: SPAWN.heading, vx: 0, vz: 0 });
  const target = useRef<WalkTarget | null>(null);
  const keys = useRef(new Set<string>());
  const clickMark = useRef<ClickMark | null>(null);
  const yaw = useRef(SPAWN.heading);
  const roomNow = useRef<RoomId>("hall");
  const grid = useRef<WalkGrid | null>(null);

  const [startTier] = useState(initialTier);
  const [tier, setTier] = useState(startTier);
  const [ready, setReady] = useState(false);
  const markReady = useCallback(() => setReady(true), []);

  const walkTo = useCallback((x: number, z: number) => {
    grid.current ??= buildWalkGrid(BOUNDS, OBSTACLES, PLAYER_RADIUS + GRID_CLEARANCE, GRID_CELL);
    const path = findPath(grid.current, player.current, reachable(x, z));
    const end = path[path.length - 1];
    if (!end) return;
    target.current = { path, placeId: null };
    clickMark.current = { x: end.x, z: end.z, at: performance.now() };
  }, []);

  useTownKeys(keys, NO_KEY_ACTIONS);

  const controls = useMemo<MuseumControls>(
    () => ({ player, target, keys, clickMark, yaw, roomNow, walkTo }),
    [walkTo],
  );

  return (
    <MuseumContext.Provider value={controls}>
      <div className="fixed inset-0 select-none overflow-hidden bg-[#efe9df]">
        <Canvas
          flat
          dpr={[1, TIERS[tier].dpr]}
          gl={{ antialias: startTier === 0, powerPreference: "high-performance" }}
          camera={{ near: NEAR, far: FAR }}
          style={{ touchAction: "none" }}
        >
          <MuseumContext.Provider value={controls}>
            <Suspense fallback={null}>
              <Scene tier={tier} startTier={startTier} setTier={setTier} ready={ready} />
              <Ready onReady={markReady} />
            </Suspense>
          </MuseumContext.Provider>
        </Canvas>
        <div
          aria-hidden
          className={`pointer-events-none absolute inset-0 z-40 bg-[#efe9df] transition-opacity duration-700 ${ready ? "opacity-0" : "opacity-100"}`}
        />
      </div>
    </MuseumContext.Provider>
  );
}

/** Compiles the scene's shaders, then lifts the cover, so the first steps don't stutter. */
function Ready({ onReady }: { onReady: () => void }) {
  const { gl, scene, camera } = useThree();

  useEffect(() => {
    gl.compile(scene, camera);
    onReady();
  }, [gl, scene, camera, onReady]);

  return null;
}

/** Where a walk to (x, z) ends: in front of the rope when (x, z) is inside a closed wing. */
function reachable(x: number, z: number): Point {
  const room = roomAt(ROOMS, x, z, "hall");
  if (room === "hall" || !CLOSED_WINGS.includes(room)) return { x, z };
  return toWorld(ROOMS[room], -ROPE_STANDOFF, 0);
}
