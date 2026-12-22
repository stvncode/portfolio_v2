import { EXHIBITS, type Release, RELEASES } from "@/data/museum";
import {
  type Doorway,
  footprint,
  localRect,
  panelSolid,
  type Room,
  type RoomId,
  type Side,
  type Slot,
  type Solid,
  toWorld,
  WALL_THICKNESS,
  wallRects,
} from "@/lib/museum/space";
import type { Bounds, Rect } from "@/lib/town/movement";

/** A bench, by its middle and the way you face when sitting on it. */
export interface Bench {
  room: RoomId;
  x: number;
  z: number;
  facing: number;
}

/** A hole in a room's ceiling that lets the daylight in. */
export interface Skylight {
  room: RoomId;
  rect: Rect;
  /** A glass pyramid stands over the hole, or a shallow light well with flat glass. */
  kind: "pyramid" | "well";
}

export const PLAYER_RADIUS = 0.45;

/** The archways from the hall into the wings. */
export const ARCH_WIDTH = 4;
export const ARCH_HEIGHT = 6;

const WING_DEPTH = 24;
const WING_HEIGHT = 7;
const PANEL_IN = 5;
const PANEL_HEIGHT = 3.2;
/** Where the wing skylights sit, in metres in from the door. */
const WING_SKYLIGHTS = [8.5, 14, 19.5];
const SKYLIGHT_ALONG = 3.4;
const SKYLIGHT_ACROSS = 4.4;
const BENCH_LENGTH = 2.2;
const BENCH_DEPTH = 0.6;
const ROPE_DEPTH = 0.4;

/** The hall in the middle, a wing per release around it, all in one world frame. */
export const ROOMS: Record<RoomId, Room> = {
  hall: { id: "hall", door: { x: 0, z: 11 }, axis: { x: 0, z: -1 }, width: 30, depth: 22, height: 11 },
  "2.8": wing("2.8", { x: -15, z: 0 }, { x: -1, z: 0 }, 14, 6),
  "2.9": wing("2.9", { x: -7, z: -11 }, { x: 0, z: -1 }, 12, 5),
  "2.10": wing("2.10", { x: 7, z: -11 }, { x: 0, z: -1 }, 12, 5),
  "2.11": wing("2.11", { x: 15, z: 0 }, { x: 1, z: 0 }, 14, 6),
};

/** Wings you can walk into. The others are roped off at their archway. */
export const OPEN_WINGS: Release[] = ["2.8"];
export const CLOSED_WINGS: Release[] = RELEASES.filter((release) => !OPEN_WINGS.includes(release));

/** Just inside the main doors, facing the wings. */
export const SPAWN = { x: 0, z: 8.5, heading: Math.PI };

export const INFO_DESK: Rect = { x: 6, z: 6.2, w: 3.2, d: 0.9 };

/** Where the guide waits, behind the desk and facing the doors. */
export const GUIDE_HOME = { x: 6, z: 5.3, heading: 0 };

export const BENCHES: Bench[] = [
  { room: "hall", x: -9, z: -5, facing: Math.PI / 2 },
  { room: "hall", x: 9, z: -5, facing: -Math.PI / 2 },
  // Facing the 2.8 end wall.
  { room: "2.8", ...toWorld(ROOMS["2.8"], 18.5, -3.5), facing: -Math.PI / 2 },
  { room: "2.8", ...toWorld(ROOMS["2.8"], 18.5, 3.5), facing: -Math.PI / 2 },
];

/** The glass pyramid over the middle of the hall: its square footprint and the height of its tip. */
export const PYRAMID = { x: 0, z: 0, base: 10, apex: 17.5 };

export const SKYLIGHTS: Skylight[] = [
  { room: "hall", rect: { x: PYRAMID.x, z: PYRAMID.z, w: PYRAMID.base, d: PYRAMID.base }, kind: "pyramid" },
  ...OPEN_WINGS.flatMap((release) =>
    WING_SKYLIGHTS.map((u) => ({
      room: release,
      rect: localRect(ROOMS[release], u, 0, SKYLIGHT_ALONG, SKYLIGHT_ACROSS),
      kind: "well" as const,
    })),
  ),
];

/** Where each exhibit goes, translated from its `placement` in the curation. */
export const SLOTS: Record<string, Slot> = {
  "player-merging": { room: "2.8", wall: "panel", size: [3.8, 2.4] },
  "genres-explorer": { room: "2.8", wall: "left", u: 11, size: [6.2, 1.9], hang: 1.8 },
  "new-sources-speakers": { room: "2.8", wall: "right", u: 13, size: [7.2, 3.4], hang: 2.6 },
  "karaoke-lyrics": { room: "2.8", wall: "end", v: 2.6, size: [3.6, 2.25], hang: 1.9 },
  "party-mode-dashboard": { room: "2.8", wall: "end", v: -2.4, size: [4.2, 2.6], hang: 1.9 },
  "sendspin-bridges": { room: "2.8", wall: "floor", u: 12, size: [4.4, 4.4] },
};

/** The openings from the hall into the wings: their footprint in the hall's wall. */
export const ARCHWAYS: Rect[] = RELEASES.map((release) => localRect(ROOMS[release], 0, 0, WALL_THICKNESS, ARCH_WIDTH));

/** Ropes across the closed wings' archways. */
export const ROPES: Rect[] = CLOSED_WINGS.map((release) => localRect(ROOMS[release], 0, 0, ROPE_DEPTH, ARCH_WIDTH));

const ARCH_GAPS: Doorway[] = RELEASES.map((release) => ({ ...ROOMS[release].door, width: ARCH_WIDTH }));
const WING_SIDES: Side[] = ["left", "right", "end"];

const WALLS: Solid[] = Object.values(ROOMS).flatMap(wallsOf);

const PANELS: Solid[] = RELEASES.flatMap((release) => panelSolid(ROOMS[release]) ?? []);

/** Everything you can't walk through: for the player, the visitors and the walk grid. */
export const OBSTACLES: Rect[] = [
  ...WALLS,
  ...PANELS,
  ...Object.values(SLOTS)
    .filter((slot) => slot.wall === "floor")
    .map((slot) => footprint(ROOMS[slot.room], slot)),
  ...BENCHES.map(benchRect),
  INFO_DESK,
  ...ROPES,
];

/** What the camera can't see through. */
export const CAMERA_WALLS: Solid[] = [...WALLS, ...PANELS];

export const BOUNDS: Bounds = boundsOf(Object.values(ROOMS));

for (const exhibit of EXHIBITS) {
  if (OPEN_WINGS.includes(exhibit.release) && !SLOTS[exhibit.id]) {
    throw new Error(`Museum exhibit "${exhibit.id}" has no slot in the floor plan`);
  }
}

/** A room's walls: the hall's have a gap at every archway, and a wing has none on its door side. */
export function wallsOf(room: Room): Solid[] {
  return room.id === "hall" ? wallRects(room, ARCH_GAPS) : wallRects(room, [], WING_SIDES);
}

/** The doorways in a room's walls: every archway for the hall, its own for a wing. */
export function doorwaysOf(room: Room): Doorway[] {
  return room.id === "hall" ? ARCH_GAPS : [{ ...room.door, width: ARCH_WIDTH }];
}

/** The floor a bench takes up. */
export function benchRect(bench: Bench): Rect {
  const sideways = Math.abs(Math.sin(bench.facing)) > 0.5;
  return {
    x: bench.x,
    z: bench.z,
    w: sideways ? BENCH_DEPTH : BENCH_LENGTH,
    d: sideways ? BENCH_LENGTH : BENCH_DEPTH,
  };
}

/** A wing off the hall, with its entrance panel. */
function wing(id: Release, door: Room["door"], axis: Room["axis"], width: number, panelWidth: number): Room {
  return {
    id,
    door,
    axis,
    width,
    depth: WING_DEPTH,
    height: WING_HEIGHT,
    panel: { u: PANEL_IN, width: panelWidth, height: PANEL_HEIGHT },
  };
}

/** The smallest bounds around every room's centre lines. */
function boundsOf(rooms: Room[]): Bounds {
  const rects = rooms.map((room) => localRect(room, room.depth / 2, 0, room.depth, room.width));
  return {
    minX: Math.min(...rects.map((rect) => rect.x - rect.w / 2)),
    maxX: Math.max(...rects.map((rect) => rect.x + rect.w / 2)),
    minZ: Math.min(...rects.map((rect) => rect.z - rect.d / 2)),
    maxZ: Math.max(...rects.map((rect) => rect.z + rect.d / 2)),
  };
}
