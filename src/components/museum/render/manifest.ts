import { EXPOSURE } from "@/lib/museum/plan";
import type { RoomId } from "@/lib/museum/space";
import data from "../../../../public/museum/bake-manifest.json";

type Vec3 = [number, number, number];

export interface BakedLightmap {
  src: string;
  /** The 1k variant for phones. */
  srcSmall: string;
  /** The atlas stores irradiance divided by this. */
  scale: number;
}

export interface BakedRoom {
  glb: string;
  /** Scanned models with their own textures, lit by probes. */
  props: string | null;
  lightmaps: BakedLightmap[];
  /** The box the room's reflection probe is projected onto: its inner faces. */
  probe: { min: Vec3; max: Vec3 };
}

export interface TextureSet {
  color: string;
  normal: string;
  /** Roughness in green, metalness in blue. */
  orm: string;
}

export type Gender = "m" | "f";

export interface BakedAvatar {
  src: string;
  srcSmall: string;
  gender: Gender;
  role: string;
  height: number;
  legLength: number;
}

export interface ClipInfo {
  duration: number;
  /** How fast the clip walks, in metres per second; null for clips that stand still. */
  speedMps: number | null;
}

export interface ClipFiles {
  legLength: number;
  clips: Record<string, ClipInfo>;
  /** Idle and the gaits, loaded before the cover lifts. */
  core: string;
  /** Everything else people do, loaded after. */
  life: string;
}

export interface BakeManifest {
  planHash: string;
  rooms: Partial<Record<RoomId, BakedRoom>>;
  materials: Record<string, { src: TextureSet; small: TextureSet }>;
  sky: string;
  people: { avatars: Record<string, BakedAvatar>; clips: Record<Gender, ClipFiles> };
}

/** What the last bake produced: public/museum/bake-manifest.json. */
export const MANIFEST = data as unknown as BakeManifest;

/** The rooms the bake produced. */
export const BAKED_ROOMS = Object.keys(MANIFEST.rooms) as RoomId[];

/** three's AgX renders mid-tones brighter than Blender's, so the browser exposes this many stops less than the renders. */
const AGX_CORRECTION = -0.3;

/** Linear scale on everything the bake lit, from the plan's exposure. */
export const EXPOSURE_SCALE = 2 ** (EXPOSURE + AGX_CORRECTION);
