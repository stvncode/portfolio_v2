export type Tier = 0 | 1 | 2;

export interface TierSettings {
  /** Upper bound of the canvas device pixel ratio. */
  dpr: number;
  /** MSAA, bloom and AgX in a post-processing composer. Without it the renderer tone-maps and the canvas antialiases. */
  post: boolean;
  /** The planar reflection on polished floors. */
  mirror: boolean;
  /** Ambient occlusion, which grounds the people. */
  ao: boolean;
  /** Depth of field in a close-up. */
  dof: boolean;
  visitors: number;
  anisotropy: number;
  /** Phone-size lightmaps, avatar textures and screenshots. Only the starting tier's value counts, so a step never refetches. */
  smallTextures: boolean;
}

/** What the device tells us before the first frame. Unknown values count as capable. */
export interface DeviceHints {
  coarsePointer: boolean;
  /** The shorter side of the screen, in CSS pixels. */
  shortSide: number;
  cores?: number;
  /** Gigabytes, as `navigator.deviceMemory` reports it. */
  memory?: number;
}

export const TIERS: Record<Tier, TierSettings> = {
  0: { dpr: 1.5, post: false, mirror: false, ao: false, dof: false, visitors: 4, anisotropy: 4, smallTextures: true },
  1: { dpr: 1.5, post: true, mirror: false, ao: false, dof: false, visitors: 8, anisotropy: 8, smallTextures: false },
  2: { dpr: 1.5, post: true, mirror: true, ao: true, dof: true, visitors: 12, anisotropy: 8, smallTextures: false },
};

const SMALL_SCREEN = 500;
const LOW_CORES = 4;
const LOW_MEMORY = 4;
/** Below this frame rate a 120 Hz screen alternates short and long frames, which reads as judder. */
const STRUGGLING_FPS = 45;
/** Share of frames that may come in slower than that before a tier counts as too much. */
const SLOW_SHARE = 0.1;
const LOWEST: Tier = 0;
const HIGHEST: Tier = 2;

/**
 * The tier to start on, from a static look at the device: phones and small
 * screens get 0, weaker computers 1, the rest 2. Reads the browser when no hints are given.
 */
export function initialTier(device: DeviceHints = readDevice()): Tier {
  if (device.coarsePointer || device.shortSide < SMALL_SCREEN) return 0;
  if ((device.cores ?? Infinity) <= LOW_CORES || (device.memory ?? Infinity) <= LOW_MEMORY) return 1;
  return 2;
}

/**
 * The tier after the frame rate held below (`-1`) or above (`1`) its bounds.
 * It never climbs more than one above the tier the device started on.
 */
export function stepTier(tier: Tier, step: -1 | 1, start: Tier): Tier {
  const ceiling = Math.min(HIGHEST, start + 1);
  return Math.max(LOWEST, Math.min(ceiling, tier + step)) as Tier;
}

/** Whether frame times on a tier, in milliseconds, out of a sample of `size`, show the device struggling with it. */
export function struggling(frameTimes: number[], size = frameTimes.length): boolean {
  const slow = frameTimes.filter((time) => time > 1000 / STRUGGLING_FPS).length;
  return slow > size * SLOW_SHARE;
}

/** Device hints from the browser. */
function readDevice(): DeviceHints {
  return {
    coarsePointer: window.matchMedia("(pointer: coarse)").matches,
    shortSide: Math.min(window.screen.width, window.screen.height),
    cores: navigator.hardwareConcurrency,
    memory: (navigator as Navigator & { deviceMemory?: number }).deviceMemory,
  };
}
