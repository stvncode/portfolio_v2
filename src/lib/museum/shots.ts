import type { Point } from "@/lib/town/pathfinding";
import type { Sight } from "./interest";
import { CAMERA_WALLS, DAIS, ROOMS, SLOTS } from "./plan";
import { fitDistance, footprint, rayBoxes, type Solid, type Vec3Like } from "./space";

/** Where the camera stands and the point it looks at. */
export interface Shot {
  position: Vec3Like;
  target: Vec3Like;
}

export interface Lens {
  /** Vertical field of view, in degrees. */
  fov: number;
  aspect: number;
  /** Shares of the screen a panel covers: from the right on wide screens, from the bottom on phones. */
  covered: { right: number; bottom: number };
}

/** A part of a sight to frame instead of all of it: its middle and size on the sight's face, x to the viewer's right. */
export interface Detail {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** How much of the free part of the screen what you look at fills. */
const FILL = 0.84;
/** Keeps off what is in the way, and off the glass. */
const CLEARANCE = 0.35;
const NEAREST = 0.8;
/** How far above the horizontal you look down at a piece you can walk around. */
const ELEVATION = 0.2;
/** Its near side is closer than its middle: this share of its depth is added to the distance. */
const DEPTH_SHARE = 0.3;
/** The camera of a conversation: behind your shoulder, looking past it at the other, with their face over the card. */
const TALK = { back: 0.85, aside: 1.05, height: 1.6, lookAt: 1.3, seated: 0.8 };
/** Room for the guide in the picture: this much wall past their middle, from the floor to over their head. */
const GUIDE = { aside: 0.5, from: 0.5, to: 2 };

/** What can stand between the camera and a wall: the walls and the centrepieces. */
const BLOCKERS: Solid[] = [
  ...CAMERA_WALLS,
  ...Object.values(SLOTS)
    .filter((slot) => slot.wall === "floor")
    .map((slot) => ({ ...footprint(ROOMS[slot.room], slot), height: DAIS.maxHeight })),
];

/**
 * The camera for looking at a sight up close, centred in the part of the screen no panel covers. Flat art, or a
 * `detail` of it, is seen square on; a 3D piece is seen from `angle`, a heading from its middle.
 */
export function closeUp(sight: Sight, lens: Lens, angle: number, detail?: Detail): Shot {
  const { normal, centre, size } = sight;
  if (!normal || size.d > 0) return aroundShot(sight, lens, angle);
  const right = { x: normal.z, z: -normal.x };
  const { x, y, w, h } = detail ?? { x: 0, y: 0, w: size.w, h: size.h };
  const middle = { x: centre.x + right.x * x, y: centre.y + y, z: centre.z + right.z * x };
  const wanted = fit(w, h, lens);
  const start = { x: middle.x + normal.x * 0.01, y: middle.y, z: middle.z + normal.z * 0.01 };
  const clear = rayBoxes(start, { x: normal.x, y: 0, z: normal.z }, BLOCKERS, wanted + CLEARANCE) - CLEARANCE;
  const distance = Math.max(NEAREST, Math.min(wanted, clear));
  const { aside, down } = shift(distance, lens);
  const position = {
    x: middle.x + normal.x * distance + right.x * aside,
    y: middle.y - down,
    z: middle.z + normal.z * distance + right.z * aside,
  };
  return { position, target: { x: position.x - normal.x, y: position.y, z: position.z - normal.z } };
}

/** The camera for a stop of the tour: the sight with the guide beside it, seen from the side you stand on. */
export function tourShot(sight: Sight, guide: Point, you: Point, lens: Lens): Shot {
  const { normal, centre, size } = sight;
  if (!normal || size.d > 0) {
    const across = 2 * (Math.hypot(guide.x - centre.x, guide.z - centre.z) + GUIDE.aside);
    const both = { ...sight, size: { w: across, h: Math.max(size.h, GUIDE.to), d: 0 } };
    return aroundShot(both, lens, Math.atan2(you.x - centre.x, you.z - centre.z));
  }
  const beside = (guide.x - centre.x) * normal.z - (guide.z - centre.z) * normal.x;
  const left = Math.min(-size.w / 2, beside - GUIDE.aside);
  const right = Math.max(size.w / 2, beside + GUIDE.aside);
  const bottom = Math.min(centre.y - size.h / 2, GUIDE.from);
  const top = Math.max(centre.y + size.h / 2, GUIDE.to);
  return closeUp(sight, lens, 0, { x: (left + right) / 2, y: (bottom + top) / 2 - centre.y, w: right - left, h: top - bottom });
}

/** The camera for talking to someone: over your shoulder on the side with more room. */
export function talkShot(you: Point, other: Point, seated = false): Shot {
  const length = Math.hypot(other.x - you.x, other.z - you.z) || 1;
  const forward = { x: (other.x - you.x) / length, z: (other.z - you.z) / length };
  const right = { x: -forward.z, z: forward.x };
  const place = (side: 1 | -1): { position: Vec3Like; clear: number } => {
    const offset = { x: right.x * TALK.aside * side - forward.x * TALK.back, z: right.z * TALK.aside * side - forward.z * TALK.back };
    const reach = Math.hypot(offset.x, offset.z);
    const direction = { x: offset.x / reach, y: 0, z: offset.z / reach };
    const clear = Math.max(0.2, rayBoxes({ x: you.x, y: TALK.height, z: you.z }, direction, CAMERA_WALLS, reach + CLEARANCE) - CLEARANCE);
    return { position: { x: you.x + direction.x * clear, y: TALK.height, z: you.z + direction.z * clear }, clear };
  };
  const [first, second] = [place(1), place(-1)];
  const { position } = second.clear > first.clear + 0.1 ? second : first;
  return { position, target: { x: other.x, y: seated ? TALK.seated : TALK.lookAt, z: other.z } };
}

/** A piece seen from `angle` and a little above. */
function aroundShot({ centre, size, normal }: Sight, lens: Lens, angle: number): Shot {
  const across = Math.max(size.w, size.d);
  const wanted = fit(across, size.h, lens) + across * DEPTH_SHARE;
  const direction = { x: Math.sin(angle), y: 0, z: Math.cos(angle) };
  // A piece in the middle of the room is a blocker itself; for one against a wall, those in the middle are.
  const clear = rayBoxes(centre, direction, normal ? BLOCKERS : CAMERA_WALLS, wanted + CLEARANCE) - CLEARANCE;
  const distance = Math.max((normal ? size.d : across) / 2 + CLEARANCE, Math.min(wanted, clear));
  const { aside, down } = shift(distance, lens);
  const right = { x: Math.cos(angle), z: -Math.sin(angle) };
  const move = (x: number, y: number, z: number): Vec3Like => ({ x: x + right.x * aside, y: y - down, z: z + right.z * aside });
  return {
    position: move(
      centre.x + direction.x * distance * Math.cos(ELEVATION),
      centre.y + distance * Math.sin(ELEVATION),
      centre.z + direction.z * distance * Math.cos(ELEVATION),
    ),
    target: move(centre.x, centre.y, centre.z),
  };
}

/** How far away something `w` by `h` fills its share of the free screen. */
function fit(w: number, h: number, { fov, aspect, covered }: Lens): number {
  return fitDistance(w / (1 - covered.right), h / (1 - covered.bottom), fov, aspect, FILL);
}

/** How far to move the camera, at `distance` from what it looks at, to centre that in the free part of the screen. */
function shift(distance: number, { fov, aspect, covered }: Lens): { aside: number; down: number } {
  const half = distance * Math.tan((fov * Math.PI) / 360);
  return { aside: covered.right * half * aspect, down: covered.bottom * half };
}
