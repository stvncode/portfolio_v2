import { EXHIBITS, type Release, RELEASES, WINGS } from "@/data/museum";
import {
  type Doorway,
  footprint,
  localRect,
  panelSolid,
  type Room,
  type RoomId,
  type Side,
  type Slot,
  slotPose,
  type Solid,
  toWorld,
  type Vec3Like,
  WALL_THICKNESS,
  wallRects,
} from "@/lib/museum/space";
import type { Bounds, Rect } from "@/lib/town/movement";
import type { Point } from "@/lib/town/pathfinding";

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

/** Linear RGB, each 0 to 1. */
export type Rgb = [number, number, number];

/**
 * A surface for the bake. A textured one names its CC0 set in scripts/museum/assets.json and is
 * multiplied by `tint`, or with `color` takes only the set's normal and roughness. An untextured one is `color`.
 */
export interface Material {
  texture?: string;
  tint?: Rgb;
  color?: Rgb;
  /** Metres one texture repeat covers, when it should differ from the asset's real-world size. */
  tileM?: number;
  roughness?: number;
  /** Multiplies the texture's roughness: below 1 polishes it. */
  roughnessScale?: number;
  normalStrength?: number;
  /** Scales the colour texture's saturation, as an HSV saturation: below 1 mutes it. */
  saturation?: number;
  /**
   * The texture is a checker of this many tiles across. The browser shows each floor tile as a random one of the same
   * colour, with its own tone and polish, so the pattern never repeats.
   */
  tiles?: number;
  metallic?: number;
  glass?: boolean;
  /** False for what the browser lights with probes instead of the lightmap: metal, glass, rope. Defaults to true. */
  bake?: boolean;
}

/** Which material each of a room's surfaces gets. */
export interface Finish {
  floor: string;
  walls: string;
  ceiling: string;
  /** Skirting, cornice and architraves. */
  trim: string;
  /** The season's accent: paint on a wing's entrance panel. */
  accent?: string;
}

/** A block something stands on. `height` is its top. */
export interface Plinth {
  room: RoomId;
  x: number;
  z: number;
  w: number;
  d: number;
  height: number;
}

/** Brass posts with a velvet rope from each to the next, and from the last back to the first. */
export interface Stanchions {
  room: RoomId;
  posts: Point[];
}

/** A scanned CC0 model by its Poly Haven id, placed by the bottom of its bounds. */
export interface Model {
  room: RoomId;
  asset: string;
  x: number;
  y: number;
  z: number;
  heading: number;
  scale: number;
  /** Half the width of floor it blocks, for the ones that stand on it. */
  radius?: number;
  /** Watts of warm light from its middle, for lamps that are switched on. */
  lamp?: number;
}

/** A fixed camera for the Cycles reference renders and the browser screenshots compared with them. */
export interface View {
  id: string;
  position: Vec3Like;
  target: Vec3Like;
  /** Vertical field of view, in degrees. */
  fov: number;
}

export const PLAYER_RADIUS = 0.45;

/** The archways from the hall into the wings. */
export const ARCH_WIDTH = 4;
export const ARCH_HEIGHT = 6;

/** The hall's main doors, closed behind you, in the middle of its door wall. */
export const ENTRANCE = { width: 3.2, height: 5 };

export const BENCH = { length: 2.2, depth: 0.6, height: 0.46 };
export const DESK_HEIGHT = 1.05;

/** How far the wing skylights' light wells rise above the ceiling. */
export const WELL_DEPTH = 1.2;

const WING_DEPTH = 24;
const WING_HEIGHT = 7;
const PANEL_IN = 5;
const PANEL_HEIGHT = 3.2;
/** Where the wing skylights sit, in metres in from the door. */
const WING_SKYLIGHTS = [8.5, 14, 19.5];
const SKYLIGHT_ALONG = 3.4;
const SKYLIGHT_ACROSS = 4.4;
const WALL_PAINT = "beige_wall_001";
const EYE = 1.6;

/** The hall in the middle, a wing per release around it, all in one world frame. */
export const ROOMS: Record<RoomId, Room> = {
  hall: { id: "hall", door: { x: 0, z: 11 }, axis: { x: 0, z: -1 }, width: 30, depth: 22, height: 11 },
  "2.8": wing("2.8", { x: -15, z: 0 }, { x: -1, z: 0 }, 14, 6),
  "2.9": wing("2.9", { x: -7, z: -11 }, { x: 0, z: -1 }, 12, 5),
  "2.10": wing("2.10", { x: 7, z: -11 }, { x: 0, z: -1 }, 12, 5),
  "2.11": wing("2.11", { x: 15, z: 0 }, { x: 1, z: 0 }, 14, 6),
};

/** Wings you can walk into. The others are behind closed doors. */
export const OPEN_WINGS: Release[] = ["2.8"];
export const CLOSED_WINGS: Release[] = RELEASES.filter((release) => !OPEN_WINGS.includes(release));

/** A few steps inside the main doors, facing the wings: far enough in for the camera to sit at its full distance. */
export const SPAWN = { x: 0, z: 6.2, heading: Math.PI };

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

/** The glass pyramid over the middle of the hall: its square footprint, the height of its tip and the glazing bays across each face. */
export const PYRAMID = { x: 0, z: 0, base: 10, apex: 17.5, bays: 6 };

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

/** Clear late-morning sun. Azimuth runs clockwise from north, which is -z; all angles in degrees. */
export const SUN = { elevation: 43, azimuth: 125, angle: 0.53, strength: 6, color: [1, 0.95, 0.88] as Rgb };

/** Unit vector from the museum toward the sun. */
export const TO_SUN: Vec3Like = toSun(SUN.elevation, SUN.azimuth);

/** The sky: a Poly Haven HDRI with its sun at the same elevation as SUN. */
export const SKY = { hdri: "kloofendal_43d_clear_puresky", strength: 1 };

/** Exposure of the Cycles reference renders, in stops. */
export const EXPOSURE = 1.5;

/** Every surface the bake builds. Wings differ only in their wall paint and accent. */
export const MATERIALS: Record<string, Material> = {
  // 80 cm slabs of muted cream and grey-white marble: the set is an 8 by 8 checker.
  hall_floor: { texture: "Tiles013", tileM: 6.4, tiles: 8, saturation: 0.45, roughnessScale: 0.45 },
  wing_floor: { texture: "herringbone_parquet", roughnessScale: 0.85 },
  ceiling: paint([0.8, 0.79, 0.76], 0.3),
  trim: paint([0.7, 0.68, 0.62]),
  walls_hall: paint([0.56, 0.5, 0.41]),
  "walls_2.8": paint([0.36, 0.45, 0.37]),
  "walls_2.9": paint([0.55, 0.45, 0.28]),
  "walls_2.10": paint([0.42, 0.2, 0.11]),
  "walls_2.11": paint([0.1, 0.13, 0.22]),
  "accent_2.8": paint([0.66, 0.38, 0.42]),
  "accent_2.9": paint([0.12, 0.3, 0.45]),
  "accent_2.10": paint([0.32, 0.08, 0.05]),
  "accent_2.11": paint([0.38, 0.03, 0.05]),
  passe_partout: { color: [0.92, 0.9, 0.85], roughness: 0.9 },
  gilt: { texture: "Metal048A", tileM: 0.5, metallic: 1, roughnessScale: 2.5, bake: false },
  brass: { texture: "Metal048A", tint: [0.86, 0.74, 0.5], tileM: 0.5, metallic: 1, roughnessScale: 3.5, bake: false },
  bronze: { color: [0.12, 0.07, 0.04], roughness: 0.35, metallic: 1, bake: false },
  // Painted glazing bars: a light cool grey, so the hall's warm bounce doesn't turn them brown against the sky.
  steel: { color: [0.5, 0.53, 0.57], roughness: 0.5, bake: false },
  // The dark slots under a floor grille's bars.
  grille_void: { color: [0.01, 0.01, 0.01], roughness: 0.9, bake: false },
  glass: { glass: true, bake: false },
  velvet: { texture: "velour_velvet", bake: false },
  leather: { texture: "brown_leather" },
  // The veneer scan is a pale, orange walnut: tinted down to a seasoned dark one.
  walnut: { texture: "european_walnut_veneer_04", tint: [0.45, 0.42, 0.4] },
  door: { texture: "european_walnut_veneer_04", tint: [0.25, 0.25, 0.27], roughnessScale: 0.8 },
  marble: { texture: "marble_01" },
};

export const FINISHES: Record<RoomId, Finish> = {
  hall: { floor: "hall_floor", walls: "walls_hall", ceiling: "ceiling", trim: "trim" },
  "2.8": wingFinish("2.8"),
  "2.9": wingFinish("2.9"),
  "2.10": wingFinish("2.10"),
  "2.11": wingFinish("2.11"),
};

/** A brass picture light above every framed print, aimed at its middle, with its power per square metre of frame. */
export const PICTURE_LIGHT = { above: 0.15, out: 0.45, wattsPerM2: 5, color: [1, 0.84, 0.66] as Rgb };

/** The card to the right of each print with its title and plaque line: size, gap from the frame and centre height. */
export const LABEL = { width: 0.3, height: 0.2, gap: 0.2, centre: 1.45 };

/** A wing's title and introduction, lettered on the back of its entrance panel. */
export const WALL_TEXT = { width: 4.4, height: 2.2, centre: 1.75 };

/** The colour of incandescent lamps, linear. */
export const LAMP_COLOR: Rgb = [1, 0.78, 0.56];
const CHANDELIER_WATTS = 120;

const BUST_PLINTH: Plinth = { room: "hall", x: 0, z: 0, w: 0.7, d: 0.7, height: 1.2 };
/** Half the side of the rope square around the bust. */
const BUST_ROPE = 1.3;

export const PLINTHS: Plinth[] = [BUST_PLINTH];

export const STANCHIONS: Stanchions[] = [{ room: "hall", posts: squareAround(BUST_PLINTH, BUST_ROPE) }];

export const MODELS: Model[] = [
  { room: "hall", asset: "marble_bust_01", x: 0, y: BUST_PLINTH.height, z: 0, heading: 0, scale: 2 },
  { room: "hall", asset: "Chandelier_01", x: -10, y: 6.5, z: 0, heading: 0, scale: 2.5, lamp: CHANDELIER_WATTS },
  { room: "hall", asset: "Chandelier_01", x: 10, y: 6.5, z: 0, heading: 0, scale: 2.5, lamp: CHANDELIER_WATTS },
  // Either side of the 2.8 archway.
  { room: "hall", asset: "potted_plant_02", x: -13.8, y: 0, z: -3.4, heading: 0, scale: 1, radius: 0.4 },
  { room: "hall", asset: "potted_plant_02", x: -13.8, y: 0, z: 3.4, heading: 2, scale: 1, radius: 0.4 },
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

export const VIEWS: View[] = [
  { id: "hall-entrance", position: { x: 0, y: EYE, z: 9.5 }, target: { x: 0, y: 4, z: -11 }, fov: 60 },
  { id: "hall-pyramid", position: { x: -12, y: EYE, z: 9 }, target: { x: 0, y: 9, z: 0 }, fov: 60 },
  { id: "hall-desk", position: { x: 1.5, y: EYE, z: 10 }, target: { x: 6, y: 1, z: 6.2 }, fov: 45 },
  { id: "door-2.9", position: { x: -5, y: EYE, z: -4 }, target: { x: -7, y: 2.8, z: -11 }, fov: 45 },
  { id: "arch-2.8", position: { x: -4, y: EYE, z: 1.5 }, target: { x: -39, y: 2.2, z: 0 }, fov: 45 },
  wingView("2.8"),
  printView("party-mode-dashboard", 3.2),
];

/** The openings from the hall into the wings: their footprint in the hall's wall. */
export const ARCHWAYS: Rect[] = RELEASES.map((release) => localRect(ROOMS[release], 0, 0, WALL_THICKNESS, ARCH_WIDTH));

/** Closed double doors fill the archways of the wings that aren't open yet. */
export const CLOSED_DOORS: Solid[] = CLOSED_WINGS.map((release) => ({
  ...localRect(ROOMS[release], 0, 0, WALL_THICKNESS, ARCH_WIDTH),
  height: ARCH_HEIGHT,
}));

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
  ...PLINTHS,
  ...STANCHIONS.map((line) => boundsRect(line.posts)),
  ...MODELS.flatMap((model) => (model.radius ? [{ x: model.x, z: model.z, w: model.radius * 2, d: model.radius * 2 }] : [])),
  ...CLOSED_DOORS,
];

/** What the camera can't see through. */
export const CAMERA_WALLS: Solid[] = [...WALLS, ...PANELS, ...CLOSED_DOORS];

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
    w: sideways ? BENCH.depth : BENCH.length,
    d: sideways ? BENCH.length : BENCH.depth,
  };
}

/** The name of the baked mesh a screenshot is shown on, so the browser can find it. Null is the main shot. */
export function canvasName(exhibitId: string, part: string | null): string {
  return `exhibit_${exhibitId}__${part ?? "main"}_canvas`;
}

/** The name of the baked card an exhibit's label is printed on. */
export function labelName(exhibitId: string): string {
  return `exhibit_${exhibitId}__label`;
}

/** The name of the baked card a wing's title and introduction are lettered on. */
export function wallTextName(release: Release): string {
  return `walltext_${release}`;
}

/** The gilt lettering over a wing's archway: its season and release, e.g. "SPRING · 2.8". */
export function signText(release: Release): string {
  const season = WINGS.find((wing) => wing.release === release)?.season ?? "";
  return `${season.split(" ")[0].toUpperCase()} · ${release}`;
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

/** A wing's surfaces: parquet, the season's wall paint and its accent. */
function wingFinish(release: Release): Finish {
  return { floor: "wing_floor", walls: `walls_${release}`, ceiling: "ceiling", trim: "trim", accent: `accent_${release}` };
}

/** Matt paint in a linear albedo, on the plaster set's normal and roughness. */
function paint(color: Rgb, normalStrength = 0.5): Material {
  return { texture: WALL_PAINT, color, normalStrength };
}

/** Unit vector toward a sun at `elevation` above the horizon and `azimuth` clockwise from north (-z). */
function toSun(elevation: number, azimuth: number): Vec3Like {
  const up = (elevation * Math.PI) / 180;
  const around = (azimuth * Math.PI) / 180;
  return { x: Math.sin(around) * Math.cos(up), y: Math.sin(up), z: -Math.cos(around) * Math.cos(up) };
}

/** Four posts at the corners of a square `half` metres out from the plinth's middle. */
function squareAround(plinth: Plinth, half: number): Point[] {
  return [
    { x: plinth.x - half, z: plinth.z - half },
    { x: plinth.x + half, z: plinth.z - half },
    { x: plinth.x + half, z: plinth.z + half },
    { x: plinth.x - half, z: plinth.z + half },
  ];
}

/** The smallest rect around the points. */
function boundsRect(points: Point[]): Rect {
  const xs = points.map((point) => point.x);
  const zs = points.map((point) => point.z);
  const [minX, maxX, minZ, maxZ] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
  return { x: (minX + maxX) / 2, z: (minZ + maxZ) / 2, w: maxX - minX, d: maxZ - minZ };
}

/** Looking down a wing from just past its entrance panel to the end wall. */
function wingView(release: Release): View {
  const room = ROOMS[release];
  const from = toWorld(room, PANEL_IN + 2.5, room.width / 3);
  const to = toWorld(room, room.depth, 0);
  return { id: `wing-${release}`, position: { ...from, y: EYE }, target: { ...to, y: 2.2 }, fov: 60 };
}

/** Standing `distance` metres in front of an exhibit's frame, looking at its middle. */
function printView(id: string, distance: number): View {
  const slot = SLOTS[id];
  const pose = slotPose(ROOMS[slot.room], slot);
  return {
    id: `print-${id}`,
    position: { x: pose.x + pose.normal.x * distance, y: EYE, z: pose.z + pose.normal.z * distance },
    target: { x: pose.x, y: pose.y, z: pose.z },
    fov: 45,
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
