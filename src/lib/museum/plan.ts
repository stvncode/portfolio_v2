import { EXHIBITS, MONA_LISA_ID, type Release, RELEASES, WINGS } from "@/data/museum";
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
import { angleDelta, type Bounds, type Rect } from "@/lib/town/movement";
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
  /** Its glass is frosted: it glows evenly and lets no sun beam through. */
  frosted?: boolean;
}

type Point3 = [number, number, number];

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
  /** Linear RGB the surface glows with, at `emissiveStrength` (default 1). A glowing material isn't baked. */
  emissive?: Rgb;
  emissiveStrength?: number;
  /** False for what the browser lights with probes instead of the lightmap: metal, glass, rope, glow. Defaults to true. */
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
  /** Defaults to pale marble. */
  material?: string;
}

/** Brass posts with a velvet rope from each to the next, and from the last back to the first unless `open`. */
export interface Stanchions {
  room: RoomId;
  posts: Point[];
  /** A line of posts rather than a loop. */
  open?: boolean;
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

/** Eye level. */
export const EYE = 1.6;

const WING_DEPTH = 24;
const WING_HEIGHT = 7;
const PANEL_IN = 5;
const PANEL_HEIGHT = 3.2;
/** Where the wing skylights sit, in metres in from the door. */
const WING_SKYLIGHTS = [8.5, 14, 19.5];
/** The wing skylights whose sun beam would fall across a print, by their place in WING_SKYLIGHTS. */
const FROSTED: Partial<Record<Release, number[]>> = { "2.8": [2], "2.9": [0, 1], "2.10": [0] };
const SKYLIGHT_ALONG = 3.4;
const SKYLIGHT_ACROSS = 4.4;
const WALL_PAINT = "beige_wall_001";
/** Half the angle you see across from the spawn, with room to spare. */
const SPAWN_VIEW = Math.PI / 4;
/** How far either side of a wing's middle its benches stand. */
const BENCH_ASIDE = 2.4;
/** The potted plants beside each archway: how far into the hall from the wall line and either side of the arch's middle. */
const PLANT = { into: 1.2, aside: 3.4, radius: 0.4 };

/** The hall in the middle, a wing per release around it, all in one world frame. */
export const ROOMS: Record<RoomId, Room> = {
  hall: { id: "hall", door: { x: 0, z: 11 }, axis: { x: 0, z: -1 }, width: 30, depth: 22, height: 11 },
  "2.8": wing("2.8", { x: -15, z: 0 }, { x: -1, z: 0 }, 14, 6),
  "2.9": wing("2.9", { x: -7, z: -11 }, { x: 0, z: -1 }, 12, 6),
  "2.10": wing("2.10", { x: 7, z: -11 }, { x: 0, z: -1 }, 12, 6),
  "2.11": wing("2.11", { x: 15, z: 0 }, { x: 1, z: 0 }, 14, 6),
  contributors: { id: "contributors", door: { x: 9, z: 11 }, axis: { x: 0, z: 1 }, width: 12, depth: 14, height: WING_HEIGHT },
};

/** Wings you can walk into. The others are behind closed doors. */
export const OPEN_WINGS: Release[] = [...RELEASES];
export const CLOSED_WINGS: RoomId[] = RELEASES.filter((release) => !OPEN_WINGS.includes(release));

/** Every room off the hall, each behind an archway: the wings and the contributors' room. */
export const GALLERIES: RoomId[] = [...RELEASES, "contributors"];

/** A few steps inside the main doors, facing the wings: far enough in for the camera to sit at its full distance. */
export const SPAWN = { x: 0, z: 6.2, heading: Math.PI };

/** The open wings you look into through their archways from the spawn. */
export const WINGS_AT_SPAWN: Release[] = OPEN_WINGS.filter((release) => {
  const { door } = ROOMS[release];
  return Math.abs(angleDelta(SPAWN.heading, Math.atan2(door.x - SPAWN.x, door.z - SPAWN.z))) < SPAWN_VIEW;
});

export const INFO_DESK: Rect = { x: 6, z: 6.2, w: 3.2, d: 0.9 };

/** Where the guide waits, behind the desk and facing the doors. */
export const GUIDE_HOME = { x: 6, z: 5.3, heading: 0 };

export const BENCHES: Bench[] = [
  { room: "hall", x: -9, z: -5, facing: Math.PI / 2 },
  { room: "hall", x: 9, z: -5, facing: -Math.PI / 2 },
  // Facing the 2.8 end wall.
  { room: "2.8", ...toWorld(ROOMS["2.8"], 18.5, -3.5), facing: -Math.PI / 2 },
  { room: "2.8", ...toWorld(ROOMS["2.8"], 18.5, 3.5), facing: -Math.PI / 2 },
  ...endBenches("2.9", 19.5),
  ...endBenches("2.10", 19.5),
  ...endBenches("2.11", 17.5),
  ...endBenches("contributors", 10.2, 1.4),
];

/** The glass pyramid over the middle of the hall: its square footprint, the height of its tip and the glazing bays across each face. */
export const PYRAMID = { x: 0, z: 0, base: 10, apex: 17.5, bays: 6 };

export const SKYLIGHTS: Skylight[] = [
  { room: "hall", rect: { x: PYRAMID.x, z: PYRAMID.z, w: PYRAMID.base, d: PYRAMID.base }, kind: "pyramid" },
  ...OPEN_WINGS.flatMap((release) =>
    WING_SKYLIGHTS.map((u, index) => ({
      room: release,
      rect: localRect(ROOMS[release], u, 0, SKYLIGHT_ALONG, SKYLIGHT_ACROSS),
      kind: "well" as const,
      frosted: FROSTED[release]?.includes(index),
    })),
  ),
  ...[4.2, 9.8].map((u) => ({
    room: "contributors" as const,
    rect: localRect(ROOMS.contributors, u, 0, SKYLIGHT_ALONG, SKYLIGHT_ACROSS),
    kind: "well" as const,
    frosted: true,
  })),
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
  walls_contributors: paint([0.24, 0.016, 0.02]),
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
  // Passes three quarters of what falls on it, 4 from the sun and 1 from the sky, spread evenly: 0.75 * 5 / pi.
  frosted_glass: glowing([0.8, 0.8, 0.8], 0.4, [1, 0.97, 0.93], 1.2),
  velvet: { texture: "velour_velvet", bake: false },
  leather: { texture: "brown_leather" },
  // The veneer scan is a pale, orange walnut: tinted down to a seasoned dark one.
  walnut: { texture: "european_walnut_veneer_04", tint: [0.45, 0.42, 0.4] },
  door: { texture: "european_walnut_veneer_04", tint: [0.25, 0.25, 0.27], roughnessScale: 0.8 },
  marble: { texture: "marble_01" },
  dark_marble: { texture: "marble_01", tint: [0.05, 0.05, 0.056], roughnessScale: 0.6 },

  // The sculptures' shared parts (scripts/museum/blender/sculptures/parts.py).
  vinyl: { color: [0.012, 0.012, 0.013], roughness: 0.12 },
  vinyl_grooves: { color: [0.02, 0.02, 0.022], roughness: 0.34 },
  label_paper: { color: [0.78, 0.72, 0.6], roughness: 0.7 },
  rubber: { color: [0.025, 0.025, 0.025], roughness: 0.85 },
  satin_black: { color: [0.022, 0.022, 0.024], roughness: 0.45 },
  lacquer_black: { color: [0.012, 0.012, 0.013], roughness: 0.08 },
  lacquer_white: { color: [0.8, 0.8, 0.78], roughness: 0.12 },
  cone_paper: { color: [0.04, 0.04, 0.045], roughness: 0.8 },
  grille_cloth: fabric([0.12, 0.12, 0.13], 0.25, 0.5),
  aluminium: { color: [0.9, 0.9, 0.91], roughness: 0.25, metallic: 1, bake: false },
  chrome: { color: [0.95, 0.95, 0.96], roughness: 0.05, metallic: 1, bake: false },
  black_metal: { color: [0.035, 0.035, 0.04], roughness: 0.3, metallic: 1, bake: false },

  // Each sculpture's own, named after its exhibit.
  "ai-radio-dj_bakelite": { color: [0.028, 0.016, 0.011], roughness: 0.22 },
  "ai-radio-dj_card": { color: [0.84, 0.8, 0.7], roughness: 0.35, bake: false },
  "ai-radio-dj_cone_paper": { color: [0.17, 0.155, 0.13], roughness: 0.85 },
  "ai-radio-dj_ink": { color: [0.03, 0.028, 0.03], roughness: 0.45, bake: false },
  "ai-radio-dj_mesh": { color: [0.07, 0.07, 0.075], roughness: 0.55, metallic: 1, bake: false },
  "ai-radio-dj_on_air": glowing([0.45, 0.02, 0.012], 0.25, [1, 0.04, 0.02], 1.5),
  "ai-radio-dj_on_air_letters": glowing([1, 0.9, 0.86], 0.3, [1, 0.82, 0.74], 4),
  "ai-radio-dj_padding": fabric([0.03, 0.08, 0.055], 0.35, 0.6),
  "ai-radio-dj_panel": { color: [0.16, 0.19, 0.17], roughness: 0.42 },
  "ai-radio-dj_rug": fabric([0.2, 0.05, 0.035], 0.5, 0.8),
  "ai-radio-dj_vu": glowing([0.95, 0.82, 0.55], 0.4, [1, 0.62, 0.26], 2),

  "multichannel-players_glow": glowing([1, 0.9, 0.76], 0.35, [1, 0.7, 0.4], 3),
  "multichannel-players_orb": glowing([0.92, 0.9, 0.86], 0.3, [1, 0.8, 0.58], 2),

  "sendspin-bridges_blue_knit": fabric([0.09, 0.19, 0.45], 0.1, 0.6),
  "sendspin-bridges_charcoal_knit": fabric([0.06, 0.06, 0.065], 0.1, 0.6),
  "sendspin-bridges_coral_knit": fabric([1, 0.42, 0.34], 0.1, 0.6),
  "sendspin-bridges_coral_silicone": { color: [0.6, 0.24, 0.19], roughness: 0.65 },
  "sendspin-bridges_glow_arch": glowing([1, 0.86, 0.68], 0.35, [1, 0.86, 0.68], 5),
  "sendspin-bridges_glow_cylinder": glowing([0.04, 0.45, 1], 0.35, [0.04, 0.45, 1], 3),
  "sendspin-bridges_glow_dome": glowing([0.42, 0.2, 1], 0.35, [0.42, 0.2, 1], 3),
  "sendspin-bridges_glow_puck": glowing([1, 0.14, 0.2], 0.35, [1, 0.14, 0.2], 3),
  "sendspin-bridges_glow_soundbar": glowing([1, 0.42, 0.06], 0.35, [1, 0.42, 0.06], 3),
  "sendspin-bridges_steel": { color: [0.56, 0.57, 0.59], roughness: 0.3, metallic: 1, bake: false },
  "sendspin-bridges_white_grille": { color: [0.55, 0.55, 0.53], roughness: 0.85 },
  "sendspin-bridges_white_shell": { color: [0.8, 0.8, 0.78], roughness: 0.4 },

  "sendspin-line-in_box": fabric([0.06, 0.14, 0.04], 0.06),
  "sendspin-line-in_carpet": fabric([0.5, 0.42, 0.34], 0.15),
  "sendspin-line-in_glow": glowing([0.3, 0.18, 0.08], 0.4, [1, 0.55, 0.2], 4),
  "sendspin-line-in_lawn": fabric([0.16, 0.3, 0.08], 0.1),
  "sendspin-line-in_linen": { color: [0.82, 0.8, 0.76], roughness: 0.9 },
  "sendspin-line-in_parquet": { texture: "herringbone_parquet", tileM: 0.68, roughnessScale: 0.85 },
  "sendspin-line-in_render": { ...paint([0.8, 0.76, 0.68], 0.3), tileM: 0.6 },
  "sendspin-line-in_slate": { color: [0.05, 0.055, 0.065], roughness: 0.65 },
  "sendspin-line-in_sofa": fabric([0.5, 0.36, 0.22], 0.12),
  "sendspin-line-in_terracotta": { color: [0.45, 0.2, 0.1], roughness: 0.8 },
  "sendspin-line-in_throw": fabric([0.22, 0.3, 0.45], 0.12),
  "sendspin-line-in_tiles": { texture: "Tiles013", tileM: 0.48, saturation: 0.45, roughnessScale: 0.5 },
  "sendspin-line-in_wall_bedroom": { ...paint([0.24, 0.3, 0.4], 0.3), tileM: 0.6 },
  "sendspin-line-in_wall_kitchen": { ...paint([0.76, 0.75, 0.71], 0.3), tileM: 0.6 },
  "sendspin-line-in_wall_living": { ...paint([0.36, 0.38, 0.28], 0.3), tileM: 0.6 },
  "sendspin-line-in_wave": glowing([0.3, 0.18, 0.08], 0.4, [1, 0.55, 0.2], 3),

  "sendspin-visualizer-hue-sync_art_ground": glowing([0.04, 0.015, 0.1], 0.3, [0.05, 0.016, 0.14], 1.5),
  "sendspin-visualizer-hue-sync_bulb_amber": glowing([0.6, 0.36, 0.22], 0.35, [1, 0.4, 0.05], 2.6),
  "sendspin-visualizer-hue-sync_bulb_magenta": glowing([0.54, 0.22, 0.32], 0.35, [0.85, 0.05, 0.3], 2.6),
  "sendspin-visualizer-hue-sync_bulb_teal": glowing([0.212, 0.44, 0.408], 0.35, [0.03, 0.6, 0.52], 2.6),
  "sendspin-visualizer-hue-sync_bulb_violet": glowing([0.32, 0.24, 0.54], 0.35, [0.3, 0.1, 0.85], 2.6),
  "sendspin-visualizer-hue-sync_felt": fabric([0.035, 0.035, 0.045], 0.6, 0.4, 0.3),
  "sendspin-visualizer-hue-sync_glow_amber": glowing([0.25, 0.1, 0.0125], 0.3, [1, 0.4, 0.05], 1.3),
  "sendspin-visualizer-hue-sync_glow_magenta": glowing([0.2125, 0.0125, 0.075], 0.3, [0.85, 0.05, 0.3], 1.3),
  "sendspin-visualizer-hue-sync_glow_teal": glowing([0.0075, 0.15, 0.13], 0.3, [0.03, 0.6, 0.52], 1.3),
  "sendspin-visualizer-hue-sync_glow_violet": glowing([0.075, 0.025, 0.2125], 0.3, [0.3, 0.1, 0.85], 1.3),
  "sendspin-visualizer-hue-sync_led_off": { color: [0.016, 0.017, 0.022], roughness: 0.18 },

  "smart-fades-beat-matching_beam_a": glowing([0.45, 0.3, 0.2], 0.4, [1, 0.42, 0.1], 2.5),
  "smart-fades-beat-matching_beam_b": glowing([0.2, 0.28, 0.45], 0.4, [0.16, 0.42, 1], 2.5),
  "smart-fades-beat-matching_grooves_a": glowing([0.02, 0.012, 0.006], 0.3, [1, 0.42, 0.1], 2.5),
  "smart-fades-beat-matching_grooves_b": glowing([0.006, 0.012, 0.02], 0.3, [0.16, 0.42, 1], 2.5),
  "smart-fades-beat-matching_label_a": { color: [0.6, 0.26, 0.07], roughness: 0.6 },
  "smart-fades-beat-matching_label_b": { color: [0.07, 0.15, 0.34], roughness: 0.6 },
  "smart-fades-beat-matching_led": glowing([0.05, 0.2, 0.05], 0.3, [0.3, 1, 0.25], 3),
  "smart-fades-beat-matching_wave_a": glowing([0.6, 0.24, 0.05], 0.35, [1, 0.42, 0.1], 0.3),
  "smart-fades-beat-matching_wave_b": glowing([0.08, 0.22, 0.6], 0.35, [0.16, 0.42, 1], 0.4),

  "smart-shuffle_album_blue": { color: [0.012, 0.035, 0.22], roughness: 0.22 },
  "smart-shuffle_album_red": { color: [0.26, 0.01, 0.014], roughness: 0.22 },
  "smart-shuffle_backlight": glowing([0.9, 0.7, 0.45], 0.5, [1, 0.72, 0.42], 1.2),
  "smart-shuffle_glow": glowing([1, 0.82, 0.55], 0.35, [1, 0.66, 0.3], 4),
  "smart-shuffle_playlist_amber": { color: [0.42, 0.15, 0.008], roughness: 0.22 },
  "smart-shuffle_playlist_teal": { color: [0.008, 0.18, 0.14], roughness: 0.22 },
  "smart-shuffle_tube": glowing([1, 0.55, 0.25], 0.2, [1, 0.42, 0.1], 6),
};

export const FINISHES: Record<RoomId, Finish> = {
  hall: { floor: "hall_floor", walls: "walls_hall", ceiling: "ceiling", trim: "trim" },
  "2.8": wingFinish("2.8"),
  "2.9": wingFinish("2.9"),
  "2.10": wingFinish("2.10"),
  "2.11": wingFinish("2.11"),
  contributors: { floor: "wing_floor", walls: "walls_contributors", ceiling: "ceiling", trim: "trim" },
};

/** A brass picture light above every framed print, aimed at its middle, with its power per square metre of frame. */
export const PICTURE_LIGHT = { above: 0.15, out: 0.45, wattsPerM2: 0.8, color: [1, 0.84, 0.66] as Rgb };

/**
 * The spot near the ceiling that lights each framed print evenly, `angle` degrees from straight down. Its beam is cut to
 * the frame, and the share `spill` of it runs out softly over `fade` metres of wall around it. `light` is what it adds,
 * in the lightmaps' unit.
 */
export const WASH = { below: 0.8, angle: 30, spill: 0.25, fade: 1.2, light: 0.95, color: [1, 0.9, 0.78] as Rgb };

/** The Mona Lisa's lights give this many times the light of the others, for each square metre of frame. */
export const MONA_LISA_LIGHT = 1.5;

/** The card to the right of each print with its title and plaque line: size, gap from the frame and centre height. */
export const LABEL = { width: 0.3, height: 0.2, gap: 0.2, centre: 1.45 };

/** A wing's title and introduction, lettered on the back of its entrance panel. */
export const WALL_TEXT = { width: 4.4, height: 2.2, centre: 1.75 };

/** The introduction of the contributors' room, lettered on its door wall right of the arch as you face it from inside. */
export const PEOPLE_TEXT = { width: 2.1, height: 2.4, v: -4.4, centre: 1.75 };

/** The colour of incandescent lamps, linear. */
export const LAMP_COLOR: Rgb = [1, 0.78, 0.56];
const CHANDELIER_WATTS = 120;

export const BUST_PLINTH: Plinth = { room: "hall", x: 0, z: 0, w: 0.7, d: 0.7, height: 1.2 };
/** Half the side of the rope square around the bust. */
const BUST_ROPE = 1.3;

/** The low stone dais a centrepiece stands on, and how tall the piece on it may rise. */
export const DAIS = { height: 0.3, maxHeight: 3 };

/** The stone plinth a sculpture stands on in front of its wall: its gap to the wall, its height and how tall the piece on it may rise. */
export const WALL_PLINTH = { gap: 0.15, height: 0.45, maxHeight: 2.4 };

/**
 * The rope in front of the Mona Lisa: how far it runs either side of the frame's middle and out from the wall,
 * how close to the wall its ends turn back, and how many posts carry it across the front.
 */
const MONA_LISA_ROPE = { half: 4, out: 1.6, back: 0.35, posts: 5 };

export const MODELS: Model[] = [
  { room: "hall", asset: "marble_bust_01", x: 0, y: BUST_PLINTH.height, z: 0, heading: 0, scale: 2 },
  { room: "hall", asset: "Chandelier_01", x: -10, y: 6.5, z: 0, heading: 0, scale: 2.5, lamp: CHANDELIER_WATTS },
  { room: "hall", asset: "Chandelier_01", x: 10, y: 6.5, z: 0, heading: 0, scale: 2.5, lamp: CHANDELIER_WATTS },
  ...archPlants("2.8", [0, 2]),
  ...archPlants("2.9", [4.1, 1]),
  ...archPlants("2.10", [5.3, 2.7]),
  ...archPlants("2.11", [3.3, 0.6]),
  ...archPlants("contributors", [1.4, 4.8]),
];

const SMALL_PORTRAIT: [number, number] = [1.3, 1.53];
/** Between the middles of two neighbouring small portraits. */
const SALON_PITCH = 1.9;
/** The small portraits' columns, from the end wall to the door: their middles in metres in from the door. */
const SALON_COLUMNS = Array.from({ length: 6 }, (_, column) => 11.75 - column * SALON_PITCH);
/** How high the lower and the upper row hang. */
const SALON_ROWS = [1.6, 3.5];

/** Six portraits under five hung over their gaps, and three columns of two beside the names; each nearest the end wall first. */
const LEFT_HANG = SALON_COLUMNS.flatMap((u, column) => [
  smallPortrait("left", u, 0),
  ...(column < SALON_COLUMNS.length - 1 ? [smallPortrait("left", u - SALON_PITCH / 2, 1)] : []),
]);
const RIGHT_HANG = SALON_COLUMNS.slice(0, 3).flatMap((u) => [smallPortrait("right", u, 0), smallPortrait("right", u, 1)]);

/**
 * Where the most active contributors hang, by rank: the first three on the end wall, the rest from there to the door,
 * taking turns between the side walls.
 */
export const PORTRAITS: Slot[] = [
  { room: "contributors", wall: "end", size: [2, 2.3], hang: 2.2 },
  { room: "contributors", wall: "end", v: -2.4, size: [1.6, 1.85], hang: 2.1 },
  { room: "contributors", wall: "end", v: 2.4, size: [1.6, 1.85], hang: 2.1 },
  ...LEFT_HANG.flatMap((slot, index) => [slot, ...RIGHT_HANG.slice(index, index + 1)]),
];

/** The marble slab with the name of everyone who isn't framed. */
export const NAMES_WALL: Slot = { room: "contributors", wall: "right", u: 3.75, size: [5.6, 3.2], hang: 2 };

/** The frame beside the arch that is waiting for the next contributor. */
export const EMPTY_FRAME: Slot = { room: "contributors", wall: "door", v: 4, size: SMALL_PORTRAIT };

/** The plinth of the year's skyline of pull requests, its long side along the room. The bars stand on its top, `height` up. */
export const SKYLINE = { rect: localRect(ROOMS.contributors, 7, 0, 3.6, 0.9), height: 0.85 };
/** The skyline's bars: a week's step along the plinth and a weekday's across it, in metres, and what 1 January 2026 was, from Monday. */
const SKYLINE_BARS = { weeks: 53, week: 0.065, weekday: 0.11, firstWeekday: 3 };
/** The lettering on the plinth's long sides: its size and how high its middle is. */
export const SKYLINE_TEXT = { width: 3.5, height: 0.46, centre: 0.47 };

/** Where each exhibit goes, translated from its `placement` in the curation. */
export const SLOTS: Record<string, Slot> = {
  "player-merging": { room: "2.8", wall: "panel", size: [3.8, 2.4] },
  "genres-explorer": { room: "2.8", wall: "left", u: 11, size: [6.2, 1.9], hang: 1.8 },
  "new-sources-speakers": { room: "2.8", wall: "right", u: 13, size: [7.2, 3.4], hang: 2.6 },
  "karaoke-lyrics": { room: "2.8", wall: "end", v: 2.6, size: [3.6, 2.25], hang: 1.9 },
  "party-mode-dashboard": { room: "2.8", wall: "end", v: -2.4, size: [4.2, 2.6], hang: 1.9 },
  "sendspin-bridges": { room: "2.8", wall: "floor", u: 12, size: [4.4, 4.4] },
  "discover-page": { room: "2.9", wall: "panel", size: [3.1, 2.6], hang: 1.68 },
  "shortcuts": { room: "2.9", wall: "left", u: 9, size: [5.75, 2.1], hang: 1.8 },
  "sonic-similarity-search": { room: "2.9", wall: "left", u: 17, size: [3.6, 2.4], hang: 1.8 },
  "smart-fades-beat-matching": { room: "2.9", wall: "right", u: 16.5, size: [4.4, 1.1] },
  "sendspin-visualizer-hue-sync": { room: "2.9", wall: "floor", u: 12, size: [4, 4] },
  "smart-playlists": { room: "2.9", wall: "end", size: [3.85, 2.6], hang: 1.9 },
  "player-bar": { room: "2.10", wall: "panel", v: -0.25, size: [5.3, 1.71] },
  "autoplay": { room: "2.10", wall: "left", u: 9, size: [5.75, 2.1], hang: 1.8 },
  "smart-shuffle": { room: "2.10", wall: "left", u: 14.2, size: [2.4, 1.3] },
  "milkdrop-visualizer": { room: "2.10", wall: "right", u: 17, size: [4.45, 3], hang: 2 },
  "ai-radio-dj": { room: "2.10", wall: "floor", u: 12, size: [4, 4] },
  "music-quiz": { room: "2.10", wall: "end", size: [3.85, 2.6], hang: 1.9 },
  "setup-wizard": { room: "2.11", wall: "panel", v: -0.25, size: [5.3, 2.09] },
  "artist-album-pages": { room: "2.11", wall: "left", u: 11, size: [7.9, 1.98], hang: 1.8 },
  "multichannel-players": { room: "2.11", wall: "left", u: 19.5, size: [2.8, 1.2] },
  "marketplace": { room: "2.11", wall: "right", u: 9.5, size: [5.75, 2.1], hang: 1.8 },
  "statistics": { room: "2.11", wall: "right", u: 18.5, size: [5.75, 2.1], hang: 1.8 },
  "sendspin-line-in": { room: "2.11", wall: "floor", u: 12, size: [4.4, 4.4] },
  "household-sharing": { room: "2.11", wall: "end", size: [7, 3.25], hang: 2.15 },
};

/** The 3D pieces, sculptures and centrepieces, by exhibit id. */
export const PIECES: string[] = EXHIBITS.filter((exhibit) => exhibit.form === "sculpture" || exhibit.form === "centerpiece").map(
  (exhibit) => exhibit.id,
);

/** The plinths of the bust, the skyline and the sculptures against a wall. The centrepieces' daises are their floor slots. */
export const PLINTHS: Plinth[] = [
  BUST_PLINTH,
  { room: "contributors", ...SKYLINE.rect, height: SKYLINE.height, material: "dark_marble" },
  ...PIECES.filter((id) => SLOTS[id].wall !== "floor").map(standOf),
];

export const STANCHIONS: Stanchions[] = [{ room: "hall", posts: squareAround(BUST_PLINTH, BUST_ROPE) }, monaLisaRope()];

export const VIEWS: View[] = [
  { id: "hall-entrance", position: { x: 0, y: EYE, z: 9.5 }, target: { x: 0, y: 4, z: -11 }, fov: 60 },
  { id: "hall-pyramid", position: { x: -12, y: EYE, z: 9 }, target: { x: 0, y: 9, z: 0 }, fov: 60 },
  { id: "hall-desk", position: { x: 1.5, y: EYE, z: 10 }, target: { x: 6, y: 1, z: 6.2 }, fov: 45 },
  { id: "door-2.9", position: { x: -5, y: EYE, z: -4 }, target: { x: -7, y: 2.8, z: -11 }, fov: 45 },
  { id: "arch-2.8", position: { x: -4, y: EYE, z: 1.5 }, target: { x: -39, y: 2.2, z: 0 }, fov: 45 },
  wingView("2.8"),
  printView("party-mode-dashboard", 3.2),
  wingView("2.9"),
  printView("smart-playlists", 3.2),
  wingView("2.10"),
  printView("music-quiz", 3.2),
  wingView("2.11"),
  printView("household-sharing", 6),
  peopleView("arch", [-9, -1.5, EYE], [14, 0, 2.2], 45),
  peopleView("end", [2.2, 1.2, EYE], [14, 0, 2], 60),
  peopleView("side", [7, 4.4, EYE], [8.5, -6, 2.2], 65),
  peopleView("names", [3.75, 1.4, EYE], [3.75, 6, 1.9], 55),
  peopleView("portrait", [11.75, -3.2, EYE], [11.75, -6, 1.6], 45),
  peopleView("door", [8.5, 3, EYE], [0, -1, 2.2], 65),
];

/** The openings from the hall into the rooms off it: their footprint in the hall's wall. */
export const ARCHWAYS: Rect[] = GALLERIES.map((id) => localRect(ROOMS[id], 0, 0, WALL_THICKNESS, ARCH_WIDTH));

/** Closed double doors fill the archways of the wings that aren't open yet. */
export const CLOSED_DOORS: Solid[] = CLOSED_WINGS.map((id) => ({
  ...localRect(ROOMS[id], 0, 0, WALL_THICKNESS, ARCH_WIDTH),
  height: ARCH_HEIGHT,
}));

const ARCH_GAPS: Doorway[] = GALLERIES.map((id) => ({ ...ROOMS[id].door, width: ARCH_WIDTH }));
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

/**
 * What a 3D piece stands on: its floor slot's dais, or for a wall slot a stone plinth in front of the wall,
 * the slot's first size along the wall and its second out from it.
 */
export function standOf(id: string): Plinth {
  const slot = SLOTS[id];
  const room = ROOMS[slot.room];
  if (slot.wall === "floor") return { room: slot.room, ...footprint(room, slot), height: DAIS.height };
  const pose = slotPose(room, slot);
  const [length, depth] = slot.size;
  const out = WALL_PLINTH.gap + depth / 2;
  const facesX = Math.abs(pose.normal.x) > Math.abs(pose.normal.z);
  return {
    room: slot.room,
    x: pose.x + pose.normal.x * out,
    z: pose.z + pose.normal.z * out,
    w: facesX ? depth : length,
    d: facesX ? length : depth,
    height: WALL_PLINTH.height,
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

/** The name of the baked card a room's title and introduction are lettered on. */
export function wallTextName(room: RoomId): string {
  return `walltext_${room}`;
}

/** The name of the baked mesh the picture of the contributor at `rank`, from 1, is shown on. */
export function portraitName(rank: number): string {
  return `contributors_portrait_${rank}_canvas`;
}

/** The name of the baked card the login and count of the contributor at `rank`, from 1, are lettered on. */
export function portraitTextName(rank: number): string {
  return `contributors_portrait_${rank}_text`;
}

/** The baked cards of the contributors' room that the browser letters: the empty frame's two, the names and the skyline's sides. */
export const PEOPLE_CARDS = {
  emptyFrame: "contributors_empty_frame_canvas",
  emptyFrameText: "contributors_empty_frame_text",
  names: "contributors_names_wall",
  /** Which side of the plinth, as you walk in. */
  skylineLeft: "contributors_skyline_left",
  skylineRight: "contributors_skyline_right",
};

/** Where a day's bar stands on the skyline's plinth, counted from 1 January: metres from its middle along the room and across it. */
export function skylineSpot(day: number): { along: number; across: number } {
  const { weeks, week, weekday, firstWeekday } = SKYLINE_BARS;
  const slot = day + firstWeekday;
  return { along: (Math.floor(slot / 7) - (weeks - 1) / 2) * week, across: ((slot % 7) - 3) * weekday };
}

/** The gilt lettering over a room's archway: a wing's season and release, e.g. "SPRING · 2.8". */
export function signText(room: RoomId): string {
  if (room === "contributors") return "CONTRIBUTORS · 2026";
  const season = WINGS.find((wing) => wing.release === room)?.season ?? "";
  return `${season.split(" ")[0].toUpperCase()} · ${room}`;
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

/** A small portrait `u` metres in from the door, in the lower (0) or upper (1) row. */
function smallPortrait(wall: "left" | "right", u: number, row: number): Slot {
  return { room: "contributors", wall, u, size: SMALL_PORTRAIT, hang: SALON_ROWS[row] };
}

/** Two benches `u` metres into a room, `aside` either side of its middle, facing its end wall. */
function endBenches(id: RoomId, u: number, aside = BENCH_ASIDE): Bench[] {
  const room = ROOMS[id];
  const facing = Math.atan2(room.axis.x, room.axis.z);
  return [-aside, aside].map((v) => ({ room: id, ...toWorld(room, u, v), facing }));
}

/** A potted plant either side of a room's archway, on the hall side, each turned by its heading. */
function archPlants(id: RoomId, headings: [number, number]): Model[] {
  return [PLANT.aside, -PLANT.aside].map((v, index) => ({
    room: "hall",
    asset: "potted_plant_02",
    ...toWorld(ROOMS[id], -PLANT.into, v),
    y: 0,
    heading: headings[index],
    scale: 1,
    radius: PLANT.radius,
  }));
}

/** An open rope across the front of the Mona Lisa, its ends turned back to the wall. */
function monaLisaRope(): Stanchions {
  const slot = SLOTS[MONA_LISA_ID];
  const pose = slotPose(ROOMS[slot.room], slot);
  const along = { x: -pose.normal.z, z: pose.normal.x };
  const { half, out, back, posts } = MONA_LISA_ROPE;
  const at = (offset: number, distance: number): Point => ({
    x: pose.x + along.x * offset + pose.normal.x * distance,
    z: pose.z + along.z * offset + pose.normal.z * distance,
  });
  const front = Array.from({ length: posts }, (_, index) => at(-half + (2 * half * index) / (posts - 1), out));
  return { room: slot.room, posts: [at(-half, back), ...front, at(half, back)], open: true };
}

/** A wing's surfaces: parquet, the season's wall paint and its accent. */
function wingFinish(release: Release): Finish {
  return { floor: "wing_floor", walls: `walls_${release}`, ceiling: "ceiling", trim: "trim", accent: `accent_${release}` };
}

/** Matt paint in a linear albedo, on the plaster set's normal and roughness. */
function paint(color: Rgb, normalStrength = 0.5): Material {
  return { texture: WALL_PAINT, color, normalStrength };
}

/** A cloth made of the velvet scan, its colour muted to `saturation` and multiplied by `tint`. */
function fabric(tint: Rgb, tileM: number, normalStrength?: number, saturation = 0): Material {
  return { texture: "velour_velvet", saturation, tint, tileM, normalStrength };
}

/** A surface glowing with linear `emissive` at `strength`: lit by the probes, not the bake. */
function glowing(color: Rgb, roughness: number, emissive: Rgb, strength: number): Material {
  return { color, roughness, emissive, emissiveStrength: strength, bake: false };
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

/** A view of the contributors' room between two (u, v, height) points in its frame. */
function peopleView(id: string, from: Point3, to: Point3, fov: number): View {
  const at = ([u, v, y]: Point3): Vec3Like => ({ ...toWorld(ROOMS.contributors, u, v), y });
  return { id: `contributors-${id}`, position: at(from), target: at(to), fov };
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
