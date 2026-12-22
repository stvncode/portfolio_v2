import * as THREE from "three";
import type { RoomId } from "@/lib/museum/space";

/** How a room looks and feels: its colours, and the light you walk into there. */
export interface Mood {
  /** Upper walls. */
  wall: string;
  /** Lower walls, below the dado rail. */
  wainscot: string;
  /** Dado rail, cornice, door surrounds. */
  trim: string;
  /** Skirting boards: dark, so the walls look grounded. */
  skirting: string;
  ceiling: string;
  /** Bench upholstery. */
  velvet: string;
  /** Hemisphere light: from above, bounced from the floor, and its strength. */
  sky: string;
  ground: string;
  ambient: number;
  /** The daylight falling through the skylights. */
  sun: string;
  sunIntensity: number;
  /** Strength of the soft studio reflections in polished surfaces. */
  reflections: number;
  fog: string;
  fogNear: number;
  fogFar: number;
  /** Tint of the light shafts and the skylight glass. */
  daylight: string;
}

/** Each room's mood. The hall is warm ivory and gold; each wing wears its season. */
export const MOODS: Record<RoomId, Mood> = {
  hall: {
    wall: "#ddd2c0",
    wainscot: "#b9aa93",
    trim: "#efe9de",
    skirting: "#54473b",
    ceiling: "#f1ece3",
    velvet: "#7a2433",
    sky: "#e3ebf6",
    ground: "#d2c3aa",
    ambient: 1.2,
    sun: "#fff0d8",
    sunIntensity: 1.35,
    reflections: 0.32,
    fog: "#e7e1d6",
    fogNear: 30,
    fogFar: 130,
    daylight: "#ffe6bd",
  },
  "2.8": {
    wall: "#cfe3d5",
    wainscot: "#eccfcf",
    trim: "#f6f2ea",
    skirting: "#86a693",
    ceiling: "#f8f7f2",
    velvet: "#c9727f",
    sky: "#e8f4ee",
    ground: "#d8cbb4",
    ambient: 1.2,
    sun: "#fff5e4",
    sunIntensity: 1.3,
    reflections: 0.32,
    fog: "#dfe9e2",
    fogNear: 28,
    fogFar: 120,
    daylight: "#f1fff5",
  },
  "2.9": {
    wall: "#eadcc0",
    wainscot: "#6f9db2",
    trim: "#f6f0e2",
    skirting: "#4f7486",
    ceiling: "#f7f2e7",
    velvet: "#3f7891",
    sky: "#f4ecdf",
    ground: "#d9c19a",
    ambient: 1.55,
    sun: "#ffd28f",
    sunIntensity: 1.8,
    reflections: 0.55,
    fog: "#eadcc3",
    fogNear: 26,
    fogFar: 110,
    daylight: "#ffd9a0",
  },
  "2.10": {
    wall: "#d79b5f",
    wainscot: "#5c3b27",
    trim: "#f0dcc0",
    skirting: "#3d271a",
    ceiling: "#f1e4d2",
    velvet: "#a8452c",
    sky: "#f6e2c8",
    ground: "#8a5d3d",
    ambient: 1.45,
    sun: "#ffc27a",
    sunIntensity: 1.6,
    reflections: 0.5,
    fog: "#e2c19c",
    fogNear: 24,
    fogFar: 100,
    daylight: "#ffcf8a",
  },
  "2.11": {
    wall: "#2c3a56",
    wainscot: "#1f2a40",
    trim: "#ebe2cf",
    skirting: "#151c2b",
    ceiling: "#e9e4da",
    velvet: "#8d1f2c",
    sky: "#dfe7f5",
    ground: "#6b5a4a",
    ambient: 1.4,
    sun: "#dbe8ff",
    sunIntensity: 1.3,
    reflections: 0.5,
    fog: "#c9d2e0",
    fogNear: 24,
    fogFar: 100,
    daylight: "#e4eeff",
  },
};

/** Gold leaf: frames, fittings and anything meant to catch the eye. */
export const gilt = new THREE.MeshStandardMaterial({ color: "#d4ac58", metalness: 1, roughness: 0.32 });

/** Warm brass: stanchions, rails, lamps. */
export const brass = new THREE.MeshStandardMaterial({ color: "#b98f45", metalness: 1, roughness: 0.4 });

/** Dark patinated bronze: glazing bars and door leaves. */
export const bronze = new THREE.MeshStandardMaterial({ color: "#4a3b2e", metalness: 0.8, roughness: 0.42 });

const stones = new Map<string, THREE.MeshStandardMaterial>();
const velvets = new Map<string, THREE.MeshPhysicalMaterial>();
const glows = new Map<string, THREE.MeshBasicMaterial>();

/** Honed stone or lacquered wood with a soft sheen, shared per colour. */
export function polished(color: string): THREE.MeshStandardMaterial {
  let material = stones.get(color);
  if (!material) {
    material = new THREE.MeshStandardMaterial({ color, roughness: 0.25, metalness: 0 });
    stones.set(color, material);
  }
  return material;
}

/** Upholstery that catches a soft sheen at grazing angles, shared per colour. */
export function velvet(color: string): THREE.MeshPhysicalMaterial {
  let material = velvets.get(color);
  if (!material) {
    const sheen = new THREE.Color(color).lerp(new THREE.Color("#ffffff"), 0.45);
    material = new THREE.MeshPhysicalMaterial({ color, roughness: 0.85, sheen: 1, sheenRoughness: 0.4, sheenColor: sheen });
    velvets.set(color, material);
  }
  return material;
}

/**
 * Something that gives off light: neon, lamp shades, skylight glass. `strength`
 * above 1 makes it brighter than white, which is what the bloom picks up.
 */
export function glowing(color: string, strength = 1): THREE.MeshBasicMaterial {
  const key = `${color}:${strength}`;
  let material = glows.get(key);
  if (!material) {
    material = new THREE.MeshBasicMaterial({
      color: new THREE.Color(color).multiplyScalar(strength),
      toneMapped: false,
      fog: false,
    });
    glows.set(key, material);
  }
  return material;
}
