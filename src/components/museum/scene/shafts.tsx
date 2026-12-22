"use client";

import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { getGlowTexture } from "@/components/town/kit/light-pool";
import { seededRandom } from "@/lib/town/scatter";
import { ROOMS, type Skylight, SKYLIGHTS } from "../floor-plan";
import { MOODS } from "../materials";
import { DAYLIGHT_SLANT } from "./lighting";
import { Motes } from "./motes";

/** One shaft of light: where it leaves the skylight, its size there, and how bright it is. */
interface Beam {
  x: number;
  z: number;
  w: number;
  d: number;
  strength: number;
}

interface ShaftsProps {
  /** Share of each skylight's shafts to draw, 0 to 1. */
  share: number;
  sparkles: boolean;
}

const BEAMS = { pyramid: 5, well: 2 };
/** Shafts start a little up inside the skylight, so their soft top edge is out of sight. */
const RISE = 0.6;
/** How much wider a shaft is at the floor than at the ceiling. */
const SPREAD = 1.18;
const SHAFT_OPACITY = 0.1;
const POOL = { opacity: 0.13, size: 1.7, lift: 0.025 };
const DUST = { pyramid: 80, well: 26 };
const TEXTURE = { width: 32, height: 256 };
const SEED = 7;

let shaftTexture: THREE.DataTexture | null = null;

/**
 * Fake god rays: soft additive shafts slanting down from every skylight, a pool of
 * light where each one lands, and dust drifting in them.
 */
export function Shafts({ share, sparkles }: ShaftsProps) {
  return (
    <>
      {SKYLIGHTS.map((skylight) => (
        <SkylightShafts key={`${skylight.rect.x}:${skylight.rect.z}`} skylight={skylight} share={share} sparkles={sparkles} />
      ))}
    </>
  );
}

/** The shafts, pools and dust under one skylight. */
function SkylightShafts({ skylight, share, sparkles }: { skylight: Skylight } & ShaftsProps) {
  const { rect, kind } = skylight;
  const top = ROOMS[skylight.room].height + RISE;
  const color = MOODS[skylight.room].daylight;
  const beams = useMemo(() => {
    const all = beamsFor(skylight);
    return all.slice(0, Math.max(1, Math.ceil(all.length * share)));
  }, [skylight, share]);
  const shafts = useMemo(() => shaftGeometry(beams, top), [beams, top]);
  const pools = useMemo(() => poolGeometry(beams, top), [beams, top]);
  const materials = useMemo(
    () => ({
      shaft: additive(getShaftTexture(), color, SHAFT_OPACITY, THREE.DoubleSide),
      pool: additive(getGlowTexture(), color, POOL.opacity, THREE.FrontSide),
    }),
    [color],
  );

  useEffect(() => () => shafts.dispose(), [shafts]);
  useEffect(() => () => pools.dispose(), [pools]);
  useEffect(
    () => () => {
      materials.shaft.dispose();
      materials.pool.dispose();
    },
    [materials],
  );

  const middle: [number, number, number] = [rect.x + (DAYLIGHT_SLANT.x * top) / 2, top / 2, rect.z + (DAYLIGHT_SLANT.z * top) / 2];
  return (
    <>
      <mesh geometry={shafts} material={materials.shaft} renderOrder={4} />
      <mesh geometry={pools} material={materials.pool} renderOrder={2} />
      {sparkles && (
        <Motes
          position={middle}
          scale={[rect.w * 1.1, top * 0.9, rect.d * 1.1]}
          count={DUST[kind]}
          color={color}
          seed={seedOf(skylight)}
        />
      )}
    </>
  );
}

/** A few overlapping shafts of different sizes, the same on every visit. */
function beamsFor(skylight: Skylight): Beam[] {
  const { rect, kind } = skylight;
  const random = seededRandom(seedOf(skylight));
  return Array.from({ length: BEAMS[kind] }, (_, index) => {
    const size = kind === "pyramid" ? 0.32 + random() * 0.22 : 0.5 + random() * 0.2;
    const w = rect.w * size;
    const d = rect.d * size;
    // The first shaft is centred; the rest scatter across the opening.
    const spread = index === 0 ? 0 : 1;
    return {
      x: rect.x + (random() - 0.5) * (rect.w - w) * spread,
      z: rect.z + (random() - 0.5) * (rect.d - d) * spread,
      w,
      d,
      strength: 0.55 + random() * 0.45,
    };
  });
}

/** Open-ended tapered prisms, from `top` down to the floor along the daylight, v running 0 at the floor to 1 at the top. */
function shaftGeometry(beams: Beam[], top: number): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  for (const beam of beams) {
    const upper = corners(beam.x, beam.z, beam.w, beam.d, top);
    const lower = corners(beam.x + DAYLIGHT_SLANT.x * top, beam.z + DAYLIGHT_SLANT.z * top, beam.w * SPREAD, beam.d * SPREAD, 0);
    for (let side = 0; side < 4; side += 1) {
      const next = (side + 1) % 4;
      quad(positions, uvs, [lower[side], lower[next], upper[next], upper[side]]);
      for (let vertex = 0; vertex < 6; vertex += 1) colors.push(beam.strength, beam.strength, beam.strength);
    }
  }
  return geometryOf(positions, uvs, colors);
}

/** A soft pool of light on the floor where each shaft lands. */
function poolGeometry(beams: Beam[], top: number): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  for (const beam of beams) {
    const x = beam.x + DAYLIGHT_SLANT.x * top;
    const z = beam.z + DAYLIGHT_SLANT.z * top;
    const ground = corners(x, z, beam.w * SPREAD * POOL.size, beam.d * SPREAD * POOL.size, POOL.lift);
    // Wound to face up.
    quad(positions, uvs, [ground[3], ground[2], ground[1], ground[0]]);
    for (let vertex = 0; vertex < 6; vertex += 1) colors.push(beam.strength, beam.strength, beam.strength);
  }
  return geometryOf(positions, uvs, colors);
}

/** Additive, unlit light that never hides what is behind it. */
function additive(map: THREE.Texture, color: string, opacity: number, side: THREE.Side): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    map,
    color,
    opacity,
    side,
    transparent: true,
    vertexColors: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    fog: false,
  });
}

/** A shaft's light: soft at its sides, faded in at the top and dimmer toward the floor. Made once. */
function getShaftTexture(): THREE.DataTexture {
  if (!shaftTexture) {
    const { width, height } = TEXTURE;
    const data = new Uint8Array(width * height * 4);
    for (let row = 0; row < height; row += 1) {
      const v = row / (height - 1);
      const along = THREE.MathUtils.smoothstep(1 - v, 0, 0.2) * (0.3 + 0.7 * v);
      for (let column = 0; column < width; column += 1) {
        const across = Math.sin((Math.PI * column) / (width - 1)) ** 2;
        const index = (row * width + column) * 4;
        data.set([255, 255, 255, Math.round(255 * along * across)], index);
      }
    }
    shaftTexture = new THREE.DataTexture(data, width, height);
    shaftTexture.magFilter = THREE.LinearFilter;
    shaftTexture.minFilter = THREE.LinearFilter;
    shaftTexture.needsUpdate = true;
  }
  return shaftTexture;
}

/** A seed of its own for each skylight. */
function seedOf({ rect }: Skylight): number {
  return SEED + Math.round(rect.x * 13 + rect.z * 7);
}

/** A rect's corners going round, at height `y`. */
function corners(x: number, z: number, w: number, d: number, y: number): THREE.Vector3[] {
  return [
    new THREE.Vector3(x - w / 2, y, z - d / 2),
    new THREE.Vector3(x + w / 2, y, z - d / 2),
    new THREE.Vector3(x + w / 2, y, z + d / 2),
    new THREE.Vector3(x - w / 2, y, z + d / 2),
  ];
}

/** Two triangles from four points going round: bottom left, bottom right, top right, top left. */
function quad(positions: number[], uvs: number[], [a, b, c, d]: THREE.Vector3[]) {
  for (const point of [a, b, c, a, c, d]) positions.push(point.x, point.y, point.z);
  uvs.push(0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1);
}

/** A geometry from flat attribute arrays. */
function geometryOf(positions: number[], uvs: number[], colors: number[]): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  return geometry;
}
