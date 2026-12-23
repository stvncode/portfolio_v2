"use client";

import { useProgress } from "@react-three/drei";
import { Canvas } from "@react-three/fiber";
import { useCallback, useMemo, useRef, useState } from "react";
import { AgXToneMapping } from "three";
import type { ClickMark, PlayerState, WalkTarget } from "@/components/town/town-context";
import { useTownKeys } from "@/components/town/use-town-keys";
import { BOUNDS, CLOSED_WINGS, OBSTACLES, PLAYER_RADIUS, ROOMS, SPAWN, VIEWS } from "@/lib/museum/plan";
import { initialTier, TIERS } from "@/lib/museum/quality";
import { type RoomId, roomAt, toWorld } from "@/lib/museum/space";
import { buildWalkGrid, findPath, type Point, type WalkGrid } from "@/lib/town/pathfinding";
import { MuseumContext, type MuseumControls } from "./museum-context";
import { VISITOR_FOOTPRINTS } from "./people/visitors";
import { Scene } from "./scene/scene";
import { Hud } from "./ui/hud";

/** Path grid resolution, in metres. */
const GRID_CELL = 0.5;
/** A little extra room so paths don't scrape walls. */
const GRID_CLEARANCE = 0.1;
/** A tap inside a closed wing walks you this far short of its doors. */
const DOOR_STANDOFF = 1.2;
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
  // `?view=<id>` shows one of the plan's reference views, to set beside the bake's render of it.
  const [view] = useState(() => VIEWS.find((candidate) => candidate.id === new URLSearchParams(window.location.search).get("view")));

  const walkTo = useCallback((x: number, z: number) => {
    grid.current ??= buildWalkGrid(BOUNDS, [...OBSTACLES, ...VISITOR_FOOTPRINTS], PLAYER_RADIUS + GRID_CLEARANCE, GRID_CELL);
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
      {/* The quality tier is on the page for devtools and performance scripts. */}
      <div className="fixed inset-0 select-none overflow-hidden bg-[#efe9df]" data-tier={tier}>
        <Canvas
          dpr={[1, TIERS[tier].dpr]}
          // With post-processing the composer resolves MSAA and tone-maps; without it the canvas and renderer do.
          gl={{ antialias: !TIERS[startTier].post, powerPreference: "high-performance" }}
          // The sun's shadows of the people, on tiers with post-processing.
          shadows={TIERS[startTier].post}
          onCreated={({ gl }) => {
            gl.toneMapping = AgXToneMapping;
            // Reading shader logs stalls the GPU, so only while developing.
            gl.debug.checkShaderErrors = process.env.NODE_ENV === "development";
          }}
          camera={{ near: NEAR, far: FAR }}
          style={{ touchAction: "none" }}
        >
          <MuseumContext.Provider value={controls}>
            <Scene tier={tier} startTier={startTier} setTier={setTier} ready={ready} onReady={markReady} view={view} />
          </MuseumContext.Provider>
        </Canvas>
        {ready && !view && <Hud room="hall" muted onMute={() => {}} onVisit={() => {}} />}
        <Cover ready={ready} />
      </div>
    </MuseumContext.Provider>
  );
}

/** A plain cover with a progress line, until the hall and its light are ready. */
function Cover({ ready }: { ready: boolean }) {
  const { progress } = useProgress();
  return (
    <div
      aria-hidden
      className={`pointer-events-none absolute inset-0 z-40 grid place-items-center bg-[#efe9df] transition-opacity duration-700 ${ready ? "opacity-0" : "opacity-100"}`}
    >
      <div className="flex w-48 flex-col items-center gap-3 text-neutral-600">
        <p className="text-sm font-medium">Opening the doors…</p>
        <div className="h-0.5 w-full overflow-hidden rounded-full bg-neutral-300">
          <div className="h-full bg-neutral-600 transition-[width] duration-300" style={{ width: `${progress}%` }} />
        </div>
      </div>
    </div>
  );
}

/** Where a walk to (x, z) ends: in front of the doors when (x, z) is inside a closed wing. */
function reachable(x: number, z: number): Point {
  const room = roomAt(ROOMS, x, z, "hall");
  if (room === "hall" || !CLOSED_WINGS.includes(room)) return { x, z };
  return toWorld(ROOMS[room], -DOOR_STANDOFF, 0);
}
