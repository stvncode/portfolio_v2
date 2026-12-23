import type { Release } from "@/data/museum";
import type { Rect } from "@/lib/town/movement";
import type { Point } from "@/lib/town/pathfinding";

export type RoomId = "hall" | Release | "contributors";

/** A free-standing wall facing the door, a little way into a wing. */
export interface Panel {
  /** Metres in from the door. */
  u: number;
  width: number;
  height: number;
}

/**
 * A rectangular room, described from its door: `u` runs from the door to the
 * end wall, `v` runs across, positive to the right of someone walking in.
 */
export interface Room {
  id: RoomId;
  /** Middle of the doorway you come in by, on the wall's centre line. */
  door: Point;
  /** Unit vector from the door into the room, along a world axis. */
  axis: Point;
  /** Wall to wall across the axis, between centre lines. */
  width: number;
  /** Door to end wall along the axis, between centre lines. */
  depth: number;
  height: number;
  panel?: Panel;
}

export type SlotWall = "left" | "right" | "end" | "door" | "panel" | "floor";

/** Where an exhibit goes, in its room's frame. */
export interface Slot {
  room: RoomId;
  wall: SlotWall;
  /** Metres in from the door: for the side walls and the floor. */
  u?: number;
  /** Metres right of the centre line: for the end and door walls, the panel and the floor. Defaults to 0. */
  v?: number;
  /**
   * Frame width and height on a wall, or for a sculpture its plinth's length along the wall and depth out from it;
   * footprint across and along the room on the floor.
   */
  size: [number, number];
  /** Height of the frame's centre above the floor. */
  hang?: number;
}

/** Where an exhibit is in the world. Wall art faces along `normal`; floor pieces face the door. */
export interface SlotPose {
  x: number;
  /** Centre height for wall art, 0 for floor pieces. */
  y: number;
  z: number;
  rotationY: number;
  normal: Point;
}

/** Where to stand to look at an exhibit, and the heading that faces it. */
export interface ViewSpot {
  x: number;
  z: number;
  facing: number;
}

/** A gap in a wall: a point on the wall's centre line and the gap's width. */
export interface Doorway {
  x: number;
  z: number;
  width: number;
}

/** A footprint extruded from the floor up to `height`. */
export interface Solid extends Rect {
  height: number;
}

export interface Vec3Like {
  x: number;
  y: number;
  z: number;
}

export type Side = "door" | "left" | "right" | "end";

/** A stretch of a wall's inner face. */
export interface Face {
  /** Middle of the stretch, on the face. */
  x: number;
  z: number;
  length: number;
  /** Turns local +z to point into the room, so local x runs along the face. */
  rotationY: number;
}

export const WALL_THICKNESS = 0.6;
export const PANEL_THICKNESS = 0.3;
/** Default height of a frame's centre. */
export const HANG = 1.75;
/** How far from the art the viewing spots are. */
export const VIEW_DISTANCE = 2.4;

const ALL_SIDES: Side[] = ["door", "left", "right", "end"];
/** Each side's inner face normal in the room frame, as (u, v). */
const INWARD: Record<Side, [number, number]> = { door: [1, 0], end: [-1, 0], left: [0, 1], right: [0, -1] };
const VIEW_SPREAD = 1.2;
const RING_SPOTS = 6;
const RING_MARGIN = 1.4;
// How far past a wall line you must be before you count as inside the next room.
const DOORWAY_MARGIN = 0.5;
const ON_LINE = 0.01;
// Scratch interval for rayBoxes, so the per-frame camera test allocates nothing.
const span = { near: 0, far: 0 };

/** World position of a point `u` metres in from the door and `v` metres to the right. */
export function toWorld(room: Room, u: number, v: number): Point {
  const right = rightOf(room.axis);
  return {
    x: room.door.x + room.axis.x * u + right.x * v,
    z: room.door.z + room.axis.z * u + right.z * v,
  };
}

/** A world Rect centred at (u, v), `along` metres long on the axis and `across` metres wide. */
export function localRect(room: Room, u: number, v: number, along: number, across: number): Rect {
  const centre = toWorld(room, u, v);
  const alongX = Math.abs(room.axis.x) > Math.abs(room.axis.z);
  return { x: centre.x, z: centre.z, w: alongX ? along : across, d: alongX ? across : along };
}

/** The room's walls on the given sides, with a gap at each doorway that sits on one of them. */
export function wallRects(room: Room, doorways: Doorway[] = [], sides: Side[] = ALL_SIDES): Solid[] {
  const solids: Solid[] = [];
  for (const side of sides) {
    const { runsAlong, fixed, start, end, gaps } = sideLine(room, side, doorways);
    // Each side runs half a wall past its corners, so the corners close.
    for (const [from, to] of split(start - WALL_THICKNESS / 2, end + WALL_THICKNESS / 2, gaps)) {
      const middle = (from + to) / 2;
      const rect = runsAlong
        ? localRect(room, middle, fixed, to - from, WALL_THICKNESS)
        : localRect(room, fixed, middle, WALL_THICKNESS, to - from);
      solids.push({ ...rect, height: room.height });
    }
  }
  return solids;
}

/**
 * The inner faces of the room's walls on the given sides: `walls` broken at
 * each doorway that sits on one of them, and `doors`, a face across each such doorway.
 */
export function innerFaces(
  room: Room,
  doorways: Doorway[] = [],
  sides: Side[] = ALL_SIDES,
): { walls: Face[]; doors: Face[] } {
  const inset = WALL_THICKNESS / 2;
  const right = rightOf(room.axis);
  const walls: Face[] = [];
  const doors: Face[] = [];
  for (const side of sides) {
    const { runsAlong, fixed, start, end, gaps } = sideLine(room, side, doorways);
    const [inU, inV] = INWARD[side];
    const normal = { x: room.axis.x * inU + right.x * inV, z: room.axis.z * inU + right.z * inV };
    const rotationY = Math.atan2(normal.x, normal.z);
    const face = ([from, to]: readonly [number, number]): Face => {
      const middle = (from + to) / 2;
      const at = runsAlong ? toWorld(room, middle, fixed + inV * inset) : toWorld(room, fixed + inU * inset, middle);
      return { ...at, length: to - from, rotationY };
    };
    walls.push(...split(start + inset, end - inset, gaps).map(face));
    doors.push(...gaps.map(face));
  }
  return { walls, doors };
}

/** What is left of `outer` once `holes` are cut out of it, as a few rects. Holes must lie inside it. */
export function subtractRects(outer: Rect, holes: Rect[]): Rect[] {
  const edges = (centre: number, size: number, key: "x" | "z", span: "w" | "d") =>
    Array.from(
      new Set([centre - size / 2, centre + size / 2, ...holes.flatMap((hole) => [hole[key] - hole[span] / 2, hole[key] + hole[span] / 2])]),
    ).sort((a, b) => a - b);
  const xs = edges(outer.x, outer.w, "x", "w");
  const zs = edges(outer.z, outer.d, "z", "d");
  const inHole = (x: number, z: number) =>
    holes.some((hole) => Math.abs(x - hole.x) < hole.w / 2 && Math.abs(z - hole.z) < hole.d / 2);
  const pieces: Rect[] = [];
  for (let row = 0; row < zs.length - 1; row += 1) {
    const z = (zs[row] + zs[row + 1]) / 2;
    const d = zs[row + 1] - zs[row];
    let from: number | null = null;
    // One past the last column closes the final run.
    for (let column = 0; column <= xs.length - 1; column += 1) {
      const open = column < xs.length - 1 && !inHole((xs[column] + xs[column + 1]) / 2, z);
      if (open && from === null) from = xs[column];
      if (!open && from !== null) {
        pieces.push({ x: (from + xs[column]) / 2, z, w: xs[column] - from, d });
        from = null;
      }
    }
  }
  return pieces;
}

/** The room's entrance panel as a solid, or null when it has none. */
export function panelSolid(room: Room): Solid | null {
  if (!room.panel) return null;
  const { u, width, height } = room.panel;
  return { ...localRect(room, u, 0, PANEL_THICKNESS, width), height };
}

/** The floor a floor piece stands on, from its slot's footprint. */
export function footprint(room: Room, slot: Slot): Rect {
  const [across, along] = slot.size;
  return localRect(room, slot.u ?? 0, slot.v ?? 0, along, across);
}

/** Where a slot's exhibit sits: on the inner face of its wall, or on the floor. */
export function slotPose(room: Room, slot: Slot): SlotPose {
  const { u, v, normal } = anchor(room, slot);
  const at = toWorld(room, u, v);
  return {
    x: at.x,
    y: slot.wall === "floor" ? 0 : (slot.hang ?? HANG),
    z: at.z,
    rotationY: Math.atan2(normal.x, normal.z),
    normal,
  };
}

/** Spots to look from: three in front of wall art, a ring around floor pieces. */
export function viewingSpots(room: Room, slot: Slot): ViewSpot[] {
  const pose = slotPose(room, slot);
  if (slot.wall === "floor") {
    const radius = Math.max(...slot.size) / 2 + RING_MARGIN;
    return Array.from({ length: RING_SPOTS }, (_, index) => {
      const angle = pose.rotationY + (index / RING_SPOTS) * Math.PI * 2;
      return facingFrom(pose, pose.x + Math.sin(angle) * radius, pose.z + Math.cos(angle) * radius);
    });
  }
  const along = { x: -pose.normal.z, z: pose.normal.x };
  return [-VIEW_SPREAD, 0, VIEW_SPREAD].map((offset) =>
    facingFrom(
      pose,
      pose.x + pose.normal.x * VIEW_DISTANCE + along.x * offset,
      pose.z + pose.normal.z * VIEW_DISTANCE + along.z * offset,
    ),
  );
}

/**
 * The room you are in. Within half a metre of a wall line (in a doorway, in
 * practice) it stays `last`, so the answer doesn't flicker as you walk through.
 */
export function roomAt(rooms: Record<RoomId, Room>, x: number, z: number, last: RoomId): RoomId {
  for (const room of Object.values(rooms)) {
    const { u, v } = toLocal(room, { x, z });
    const inside =
      u > DOORWAY_MARGIN && u < room.depth - DOORWAY_MARGIN && Math.abs(v) < room.width / 2 - DOORWAY_MARGIN;
    if (inside) return room.id;
  }
  return last;
}

/**
 * Unit walking direction for keyboard input relative to the camera's `yaw`:
 * `forward` walks away from the camera and `right` to its right, each -1 to 1.
 */
export function moveDirection(yaw: number, forward: number, right: number): Point {
  const x = Math.sin(yaw) * forward - Math.cos(yaw) * right;
  const z = Math.cos(yaw) * forward + Math.sin(yaw) * right;
  const length = Math.hypot(x, z);
  if (length === 0) return { x: 0, z: 0 };
  return { x: x / length, z: z / length };
}

/**
 * Distance along a ray to the first solid it enters, or `far` when none is closer.
 * `direction` must be a unit vector. A ray that starts inside a solid hits it at 0.
 */
export function rayBoxes(origin: Vec3Like, direction: Vec3Like, solids: Solid[], far = Infinity): number {
  let nearest = far;
  for (const solid of solids) {
    span.near = 0;
    span.far = nearest;
    const hit =
      clip(origin.x, direction.x, solid.x - solid.w / 2, solid.x + solid.w / 2) &&
      clip(origin.y, direction.y, 0, solid.height) &&
      clip(origin.z, direction.z, solid.z - solid.d / 2, solid.z + solid.d / 2);
    if (hit && span.near < nearest) nearest = span.near;
  }
  return nearest;
}

/**
 * Camera distance at which a `width` by `height` piece fills `fill` of a view
 * with vertical field of view `fov` (degrees, as on a three.js camera) and `aspect`.
 */
export function fitDistance(width: number, height: number, fov: number, aspect: number, fill = 0.82): number {
  const tan = Math.tan((fov * Math.PI) / 360);
  return Math.max(height / (2 * tan * fill), width / (2 * tan * aspect * fill));
}

/**
 * How near a camera comes, in metres, before a picture with `pixelsPerMetre` looks soft: its pixels are then as large as
 * those of a view `height` pixels high, with vertical field of view `fov` (degrees, as on a three.js camera).
 */
export function softDistance(pixelsPerMetre: number, height: number, fov: number): number {
  return height / (2 * Math.tan((fov * Math.PI) / 360) * pixelsPerMetre);
}

/** Narrows `span` to where the ray is between `min` and `max` on one axis; false when nothing is left. */
function clip(origin: number, direction: number, min: number, max: number): boolean {
  if (direction === 0) return origin >= min && origin <= max;
  const first = (min - origin) / direction;
  const second = (max - origin) / direction;
  span.near = Math.max(span.near, Math.min(first, second));
  span.far = Math.min(span.far, Math.max(first, second));
  return span.near <= span.far;
}

/** A slot's position in the room frame and the way its art faces. */
function anchor(room: Room, slot: Slot): { u: number; v: number; normal: Point } {
  const right = rightOf(room.axis);
  const back = { x: -room.axis.x, z: -room.axis.z };
  const inner = room.width / 2 - WALL_THICKNESS / 2;
  switch (slot.wall) {
    case "left":
      return { u: slot.u ?? 0, v: -inner, normal: right };
    case "right":
      return { u: slot.u ?? 0, v: inner, normal: { x: -right.x, z: -right.z } };
    case "end":
      return { u: room.depth - WALL_THICKNESS / 2, v: slot.v ?? 0, normal: back };
    case "door":
      return { u: WALL_THICKNESS / 2, v: slot.v ?? 0, normal: room.axis };
    case "panel":
      if (!room.panel) throw new Error(`Room ${room.id} has no panel`);
      return { u: room.panel.u - PANEL_THICKNESS / 2, v: slot.v ?? 0, normal: back };
    case "floor":
      return { u: slot.u ?? 0, v: slot.v ?? 0, normal: back };
  }
}

/** A side's wall centre line in the room frame, and the doorway gaps along it. */
function sideLine(room: Room, side: Side, doorways: Doorway[]) {
  const half = room.width / 2;
  const runsAlong = side === "left" || side === "right";
  const fixed = side === "door" ? 0 : side === "end" ? room.depth : side === "left" ? -half : half;
  const [start, end] = runsAlong ? [0, room.depth] : [-half, half];
  const gaps = doorways
    .map((doorway) => ({ ...toLocal(room, doorway), width: doorway.width }))
    .filter((hole) => Math.abs((runsAlong ? hole.v : hole.u) - fixed) < ON_LINE)
    .map((hole) => {
      const at = runsAlong ? hole.u : hole.v;
      return [at - hole.width / 2, at + hole.width / 2] as const;
    })
    .sort((a, b) => a[0] - b[0]);
  return { runsAlong, fixed, start, end, gaps };
}

/** The right-hand side of someone facing `axis`. */
function rightOf(axis: Point): Point {
  return { x: -axis.z, z: axis.x };
}

/** A world point in the room's (u, v) frame. */
function toLocal(room: Room, point: Point): { u: number; v: number } {
  const right = rightOf(room.axis);
  const dx = point.x - room.door.x;
  const dz = point.z - room.door.z;
  return { u: dx * room.axis.x + dz * room.axis.z, v: dx * right.x + dz * right.z };
}

/** The pieces of [start, end] left after cutting out `gaps`, which are sorted by where they start. */
function split(start: number, end: number, gaps: (readonly [number, number])[]): [number, number][] {
  const pieces: [number, number][] = [];
  let from = start;
  for (const [gapStart, gapEnd] of gaps) {
    if (gapStart > from) pieces.push([from, Math.min(gapStart, end)]);
    from = Math.max(from, gapEnd);
  }
  if (from < end) pieces.push([from, end]);
  return pieces;
}

/** A view spot at (x, z), facing the pose. */
function facingFrom(pose: SlotPose, x: number, z: number): ViewSpot {
  return { x, z, facing: Math.atan2(pose.x - x, pose.z - z) };
}
