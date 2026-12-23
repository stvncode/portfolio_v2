import { EXHIBITS } from "@/data/museum";
import contributors from "@/data/museum-contributors.json";
import { angleDelta, type Rect } from "@/lib/town/movement";
import type { Point } from "@/lib/town/pathfinding";
import { CAMERA_WALLS, EMPTY_FRAME, NAMES_WALL, PIECES, PORTRAITS, ROOMS, SKYLINE, SLOTS, standOf } from "./plan";
import { rayBoxes, type RoomId, type Slot, slotPose, type Vec3Like, type ViewSpot, viewingSpots } from "./space";

/**
 * Something you can walk up to and use: look at it closely, or talk to them. A `portrait` goes by its GitHub login, a
 * `person` by their id in the cast, a `display` is one of the contributors' room's other pieces.
 */
export type Interest =
  | { kind: "exhibit"; id: string }
  | { kind: "person"; id: string }
  | { kind: "portrait"; id: string }
  | { kind: "display"; id: "names" | "skyline" | "empty-frame" };

/** An interest that stays where it is: what there is to see, and where to stand for it. */
export interface Sight {
  interest: Interest;
  room: RoomId;
  centre: Vec3Like;
  /** Across its front, up, and front to back. */
  size: { w: number; h: number; d: number };
  /** Out from the wall it is on or against; null for what you can walk around. */
  normal: Point | null;
  /** The heading its front faces. */
  front: number;
  /** The floor it takes up, or for wall art its stretch of wall. */
  rect: Rect;
  spots: ViewSpot[];
}

/** Someone in the museum, where they are right now. */
export interface Presence {
  /** Their id in the cast. */
  id: string;
  x: number;
  z: number;
  heading: number;
  room: RoomId;
  /** The exhibit they are looking at, if any. */
  at: string | null;
  /** On a bench: they can't turn to you, so you talk to them from the front. */
  seated: boolean;
}

/** How near you must be to use something, in metres from its edge. */
const REACH = 2.6;
/** Wide art is looked at from further away: this much more reach per metre of width. */
const REACH_PER_WIDTH = 0.15;
const REACH_PERSON = 2.4;
/** How far apart you stand to talk, and how far round someone you try each next spot when a wall is in the way, in radians. */
const TALKING_DISTANCE = 1.45;
const AROUND = [0, 0.7, -0.7, 1.4, -1.4, 2.1, -2.1, Math.PI];
const FACE = 1.6;
/** Once offered, something stays on offer this much further out, so the prompt doesn't flicker. */
const KEEP = 0.4;
/** Half the angle you can use things in, from where the camera looks. */
const LOOKING = 1.1;
/** Metres of extra distance one radian off the middle of the view counts as, when picking between two things. */
const OFF_CENTRE = 1.2;
const WALL_ART_DEPTH = 0.12;
/** How high each 3D piece rises above the floor, in metres, as baked. */
const PIECE_TOPS: Record<string, number> = {
  "sendspin-bridges": 2.7,
  "sendspin-visualizer-hue-sync": 3,
  "smart-fades-beat-matching": 1.85,
  "ai-radio-dj": 2.7,
  "smart-shuffle": 2.8,
  "multichannel-players": 1.55,
  "sendspin-line-in": 1.3,
};

/** The skyline's bars on their plinth: how high the tallest rises above the floor, and where people stand along it. */
const SKYLINE_TOP = 1.6;
const SKYLINE_SPOTS = { along: 1, away: 1.9 };

/** Everything in the museum you can look at closely. */
export const SIGHTS: Sight[] = [
  ...EXHIBITS.filter((exhibit) => SLOTS[exhibit.id]).map((exhibit) => exhibitSight(exhibit.id)),
  ...contributors.framed.map(({ login }, index) => hungSight({ kind: "portrait", id: login }, PORTRAITS[index])),
  hungSight({ kind: "display", id: "names" }, NAMES_WALL),
  hungSight({ kind: "display", id: "empty-frame" }, EMPTY_FRAME),
  skylineSight(),
];

/** Something flat on a wall. */
export function hungSight(interest: Interest, slot: Slot): Sight {
  const { x, y, z, normal, rotationY } = slotPose(ROOMS[slot.room], slot);
  const [w, h] = slot.size;
  return {
    interest,
    room: slot.room,
    centre: { x, y, z },
    size: { w, h, d: 0 },
    normal,
    front: rotationY,
    rect: alongWall({ x, z, normal }, w),
    spots: viewingSpots(ROOMS[slot.room], slot),
  };
}

export function sameInterest(a: Interest | null, b: Interest | null): boolean {
  return a?.kind === b?.kind && a?.id === b?.id;
}

/** The sight an interest stands for; undefined for people. */
export function findSight(interest: Interest | null | undefined): Sight | undefined {
  return SIGHTS.find((sight) => sight.interest.kind === interest?.kind && sight.interest.id === interest.id);
}

/** Whether you can use the sight from floor point `at`, `extra` metres of reach included. */
export function reachesSight(at: Point, sight: Sight, extra = 0): boolean {
  const { x, z } = sight.centre;
  if (sight.normal && (at.x - x) * sight.normal.x + (at.z - z) * sight.normal.z <= 0) return false;
  return distanceTo(sight.rect, at) <= REACH + (sight.normal ? sight.size.w * REACH_PER_WIDTH : 0) + extra;
}

/** Whether you are near enough to someone to talk, `extra` metres of reach included, with no wall in between. */
export function reachesPerson(at: Point, person: Presence, extra = 0): boolean {
  return Math.hypot(person.x - at.x, person.z - at.z) <= REACH_PERSON + extra && inTheOpen(at, person);
}

/** Where to stand to talk to someone: on your side of them, unless a wall is there, or in front of them when they sit. */
export function talkingSpot(you: Point, person: Presence): Point {
  const spot = (way: number) => ({ x: person.x + Math.sin(way) * TALKING_DISTANCE, z: person.z + Math.cos(way) * TALKING_DISTANCE });
  if (person.seated) return spot(person.heading);
  const yours = Math.atan2(you.x - person.x, you.z - person.z);
  return AROUND.map((turn) => spot(yours + turn)).find((at) => inTheOpen(at, person)) ?? spot(yours);
}

/**
 * What you could use from where you stand in `room` with the camera looking along `yaw`: the nearest thing within
 * reach, the ones in the middle of the view first. `current`, what was on offer last, stays a little longer.
 */
export function withinReach(at: Point, yaw: number, room: RoomId, people: Iterable<Presence>, current: Interest | null): Interest | null {
  let best: Interest | null = null;
  let bestScore = Infinity;
  const consider = (interest: Interest, target: Point, distance: number) => {
    const off = Math.abs(angleDelta(yaw, Math.atan2(target.x - at.x, target.z - at.z)));
    if (off > LOOKING) return;
    const score = distance + off * OFF_CENTRE - (sameInterest(interest, current) ? KEEP : 0);
    if (score >= bestScore) return;
    best = interest;
    bestScore = score;
  };
  for (const sight of SIGHTS) {
    if (sight.room !== room || !reachesSight(at, sight, sameInterest(sight.interest, current) ? KEEP : 0)) continue;
    consider(sight.interest, sight.centre, distanceTo(sight.rect, at));
  }
  for (const person of Array.from(people)) {
    const interest: Interest = { kind: "person", id: person.id };
    if (person.room !== room || !reachesPerson(at, person, sameInterest(interest, current) ? KEEP : 0)) continue;
    consider(interest, person, Math.hypot(person.x - at.x, person.z - at.z));
  }
  return best;
}

/** An exhibit from the floor plan: a framed print, or a 3D piece on its stand. */
function exhibitSight(id: string): Sight {
  const slot = SLOTS[id];
  const hung = hungSight({ kind: "exhibit", id }, slot);
  if (!PIECES.includes(id)) return hung;
  const stand = standOf(id);
  const top = PIECE_TOPS[id];
  const [w, d] = slot.size;
  return {
    ...hung,
    centre: { x: stand.x, y: top / 2, z: stand.z },
    size: { w, h: top, d },
    normal: slot.wall === "floor" ? null : hung.normal,
    rect: stand,
  };
}

/** The year's skyline, which people look at from its two long sides. The room runs along z. */
function skylineSight(): Sight {
  const { rect } = SKYLINE;
  const spots = [-1, 1].flatMap((side) =>
    [-SKYLINE_SPOTS.along, SKYLINE_SPOTS.along].map((along) => ({
      x: rect.x + side * SKYLINE_SPOTS.away,
      z: rect.z + along,
      facing: (-side * Math.PI) / 2,
    })),
  );
  return {
    interest: { kind: "display", id: "skyline" },
    room: "contributors",
    centre: { x: rect.x, y: SKYLINE_TOP / 2, z: rect.z },
    size: { w: rect.d, h: SKYLINE_TOP, d: rect.w },
    normal: null,
    front: -Math.PI / 2,
    rect,
    spots,
  };
}

/** Whether there is no wall between two people. */
function inTheOpen(from: Point, to: Point): boolean {
  const distance = Math.hypot(to.x - from.x, to.z - from.z);
  if (distance === 0) return true;
  const direction = { x: (to.x - from.x) / distance, y: 0, z: (to.z - from.z) / distance };
  return rayBoxes({ x: from.x, y: FACE, z: from.z }, direction, CAMERA_WALLS, distance) === distance;
}

/** The stretch of wall `width` metres of flat art covers. */
function alongWall(pose: { x: number; z: number; normal: Point }, width: number): Rect {
  const facesX = Math.abs(pose.normal.x) > Math.abs(pose.normal.z);
  return { x: pose.x, z: pose.z, w: facesX ? WALL_ART_DEPTH : width, d: facesX ? width : WALL_ART_DEPTH };
}

/** Metres from a floor point to the nearest edge of a rect, 0 inside it. */
function distanceTo(rect: Rect, at: Point): number {
  return Math.hypot(Math.max(Math.abs(at.x - rect.x) - rect.w / 2, 0), Math.max(Math.abs(at.z - rect.z) - rect.d / 2, 0));
}
