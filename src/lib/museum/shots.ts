import type { Point } from "@/lib/town/pathfinding";
import type { Sight } from "./interest";
import { CAMERA_WALLS, DAIS, ROOMS, SKYLINE, SLOTS } from "./plan";
import { fitDistance, footprint, rayBoxes, roomAt, type Solid, type Vec3Like } from "./space";

/** Where the camera stands and the point it looks at. */
export interface Shot {
  position: Vec3Like;
  target: Vec3Like;
  /** Nothing closer to the camera than this shows, so it can look past what stands in the middle of a room. */
  near?: number;
  /** Its vertical field of view, in degrees, when that isn't the lens's own. */
  fov?: number;
}

export interface Lens {
  /** Vertical field of view, in degrees. */
  fov: number;
  aspect: number;
  /** The shares of the screen that a panel or card covers, from the right and from the bottom. */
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
/**
 * Room for the guide in the picture: this much wall past their middle, from the floor to over their head. In a narrow
 * picture the camera is so close that they look further aside, for standing in front of the wall.
 */
const GUIDE = { aside: 0.5, asideNarrow: 0.9, from: 0.5, to: 2 };
/** The width by height under which a picture is narrow. */
const NARROW = 1.2;
/** How far off a wall a line has to start to leave it. */
const OFF_WALL = 0.01;
/** How far the brass band around a dais sticks out. */
const BAND = 0.01;

/** The ways to the walls from a piece in the middle of a room: none is closer in between. */
const SIDES = [{ x: 1, y: 0, z: 0 }, { x: -1, y: 0, z: 0 }, { x: 0, y: 0, z: 1 }, { x: 0, y: 0, z: -1 }];

/** What stands in the middle of the rooms. */
const CENTREPIECES: Solid[] = [
  ...Object.values(SLOTS)
    .filter((slot) => slot.wall === "floor")
    .map((slot) => ({ ...footprint(ROOMS[slot.room], slot), height: DAIS.maxHeight })),
  { ...SKYLINE.rect, height: DAIS.maxHeight },
];

/**
 * The camera for looking at a sight up close, so that it fills the part of the screen no panel covers. Flat art, or a
 * `detail` of it, is seen square on, with a wider lens where the camera can't stand far enough back for all of it; a 3D
 * piece is seen from `angle`, a heading from its middle.
 */
export function closeUp(sight: Sight, lens: Lens, angle: number, detail?: Detail): Shot {
  const { normal, centre, size } = sight;
  if (!normal || size.d > 0) return aroundShot(sight, lens, angle, true);
  const { x, y, w, h } = detail ?? { x: 0, y: 0, w: size.w, h: size.h };
  const middle = { x: centre.x + normal.z * x, y: centre.y + y, z: centre.z - normal.x * x };
  const start = { x: middle.x + normal.x * OFF_WALL, y: middle.y, z: middle.z + normal.z * OFF_WALL };
  const open = openFloor(sight, normal);
  const roomy = fit(w, h, lens);
  // From closer by than this, only a wider lens shows all of it.
  const whole = roomy * FILL;
  // Further back than this, looking past what is in the middle of the room would cut into the floor you see. A wider
  // lens sees floor that is closer to it, and a wide screen has floor beside the card at the bottom.
  const below = lens.aspect > 1 ? 1 + lens.covered.bottom : 1 - lens.covered.bottom;
  const floorFrom = middle.y / (Math.tan((lens.fov * Math.PI) / 360) * below);
  const furthest = open + floorFrom < whole ? open / (1 - floorFrom / whole) : open + floorFrom;
  const wanted = Math.min(roomy, furthest);
  const clear = rayBoxes(start, { x: normal.x, y: 0, z: normal.z }, CAMERA_WALLS, wanted + CLEARANCE) - CLEARANCE;
  const distance = Math.max(NEAREST, Math.min(wanted, clear));
  return {
    position: { x: middle.x + normal.x * distance, y: middle.y, z: middle.z + normal.z * distance },
    target: middle,
    near: Math.max(0, distance - open),
    fov: widened(lens.fov, whole / distance),
  };
}

/** The camera for a stop of the tour: the sight with the guide beside it, seen from the side you stand on. */
export function tourShot(sight: Sight, guide: Point, you: Point, lens: Lens): Shot {
  const { normal, centre, size } = sight;
  if (!normal || size.d > 0) {
    const across = 2 * (Math.hypot(guide.x - centre.x, guide.z - centre.z) + GUIDE.aside);
    const both = { ...sight, size: { w: across, h: Math.max(size.h, GUIDE.to), d: 0 } };
    return aroundShot(both, lens, Math.atan2(you.x - centre.x, you.z - centre.z), false);
  }
  const beside = (guide.x - centre.x) * normal.z - (guide.z - centre.z) * normal.x;
  const aside = lens.aspect * (1 - lens.covered.right) < NARROW ? GUIDE.asideNarrow : GUIDE.aside;
  const left = Math.min(-size.w / 2, beside - aside);
  const right = Math.max(size.w / 2, beside + aside);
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

/**
 * A piece seen from `angle` and a little above, with a wider lens where the camera can't stand far enough back. For a
 * piece that `turns` in the middle of a room, the camera is as far away on every side, so it never jumps.
 */
function aroundShot({ centre, size, normal }: Sight, lens: Lens, angle: number, turns: boolean): Shot {
  const across = Math.max(size.w, size.d);
  const roomy = fit(across, size.h, lens);
  const wanted = roomy + across * DEPTH_SHARE;
  const direction = { x: Math.sin(angle), y: 0, z: Math.cos(angle) };
  // A piece in the middle of the room is in its own way; for one against a wall, those in the middle are.
  const blockers = normal ? [...CAMERA_WALLS, ...CENTREPIECES] : CAMERA_WALLS;
  const ways = turns && !normal ? SIDES : [direction];
  const clear = Math.min(...ways.map((way) => rayBoxes(centre, way, blockers, wanted + CLEARANCE))) - CLEARANCE;
  const distance = Math.max((normal ? size.d : across) / 2 + CLEARANCE, Math.min(wanted, clear));
  return {
    position: {
      x: centre.x + direction.x * distance * Math.cos(ELEVATION),
      y: centre.y + distance * Math.sin(ELEVATION),
      z: centre.z + direction.z * distance * Math.cos(ELEVATION),
    },
    target: centre,
    fov: widened(lens.fov, (roomy * FILL) / distance),
  };
}

/** How far out from a sight's wall the floor is open, before what stands in the middle of its room. */
function openFloor({ centre, room }: Sight, normal: Point): number {
  const gaps = CENTREPIECES.filter((piece) => roomAt(ROOMS, piece.x, piece.z, "hall") === room).map((piece) => {
    const half = (Math.abs(normal.x) * piece.w + Math.abs(normal.z) * piece.d) / 2;
    return (piece.x - centre.x) * normal.x + (piece.z - centre.z) * normal.z - half - BAND;
  });
  return Math.min(Infinity, ...gaps.filter((gap) => gap > 0));
}

/** How far away something `w` by `h` fills its share of the free screen. */
function fit(w: number, h: number, { fov, aspect, covered }: Lens): number {
  return fitDistance(w / (1 - covered.right), h / (1 - covered.bottom), fov, aspect, FILL);
}

/** The field of view that shows `by` times as much as `fov` from the same spot, in degrees. Never less than `fov`. */
function widened(fov: number, by: number): number {
  return by <= 1 ? fov : (Math.atan(Math.tan((fov * Math.PI) / 360) * by) * 360) / Math.PI;
}
