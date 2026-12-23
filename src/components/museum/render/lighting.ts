import * as THREE from "three";
import { LightProbeGenerator } from "three/examples/jsm/lights/LightProbeGenerator.js";
import { DAIS, PIECES, standOf } from "@/lib/museum/plan";
import type { RoomId } from "@/lib/museum/space";
import { BAKED_ROOMS, MANIFEST } from "./manifest";
import type { ProbeBox } from "./materials";

/** Reflection probe resolution, per cube face. */
const PROBE_SIZE = 256;
/** Probes sit in the middle of their room, just over the tallest piece that may stand there. */
const PROBE_HEIGHT = DAIS.height + DAIS.maxHeight + 0.3;
/** The 3D pieces' stands. */
const STANDS = PIECES.map(standOf);
/** The irradiance grid that lights the people: its face size, height above the floor and spacing in metres. */
const SH_SIZE = 32;
const SH_HEIGHT = 1.2;
const SH_SPACING = 4;
/** How far the outer probes stay in from the walls. */
const SH_MARGIN = 0.5;
/** Irradiance probes captured at a time behind the cover. Reading one back from the GPU takes a few frames. */
const SH_AT_ONCE = 16;
const NEAR = 0.05;
const FAR = 300;

/** One room's lighting for what the bake doesn't cover: a reflection probe and a grid of irradiance probes. */
export interface RoomLighting {
  box: ProbeBox;
  /** Prefiltered, so it serves every roughness. Captures update it in place. */
  envMap: THREE.Texture;
  grid: ShGrid;
}

interface ShGrid {
  /** Probe positions along x and z. */
  xs: number[];
  zs: number[];
  /** Row by row along x, then z: `zs.length` rows of `xs.length`. */
  probes: THREE.SphericalHarmonics3[];
}

/**
 * Light from the bake for what the bake doesn't light itself: reflections for every material and diffuse light for
 * people and props. Each room is captured in the browser once its geometry is in, and again when something new
 * appears in it, so it reflects what is there.
 */
export class Lighting {
  readonly rooms: Partial<Record<RoomId, RoomLighting>> = {};
  /** Kept out of every capture: people, markers, the mirror's helpers. */
  readonly hidden = new Set<THREE.Object3D>();
  /** Raised for every finished irradiance grid, so receivers with a fixed spot know to sample again. */
  version = 0;
  /** True once every room has been captured, grids included. */
  settled = false;

  private readonly gl: THREE.WebGLRenderer;
  private readonly mirrorOn: THREE.IUniform<number>;
  private readonly pmrem: THREE.PMREMGenerator;
  private readonly cubes = new Map<RoomId, { camera: THREE.CubeCamera; prefiltered: THREE.WebGLRenderTarget }>();
  private readonly shCameras = Array.from(
    { length: SH_AT_ONCE },
    () => new THREE.CubeCamera(NEAR, FAR, new THREE.WebGLCubeRenderTarget(SH_SIZE, { type: THREE.HalfFloatType })),
  );
  private dirty = false;
  private generation = 0;

  /** `mirrorOn` turns the floor mirror off during captures: it holds the main camera's view, not the probe's. */
  constructor(gl: THREE.WebGLRenderer, mirrorOn: THREE.IUniform<number>) {
    this.gl = gl;
    this.mirrorOn = mirrorOn;
    this.pmrem = new THREE.PMREMGenerator(gl);
    for (const id of BAKED_ROOMS) {
      const { min, max } = MANIFEST.rooms[id]!.probe;
      const box = {
        min: new THREE.Vector3(...min),
        max: new THREE.Vector3(...max),
        center: new THREE.Vector3((min[0] + max[0]) / 2, PROBE_HEIGHT, (min[2] + max[2]) / 2),
      };
      const camera = new THREE.CubeCamera(NEAR, FAR, new THREE.WebGLCubeRenderTarget(PROBE_SIZE, { type: THREE.HalfFloatType }));
      camera.position.copy(box.center);
      const prefiltered = this.pmrem.fromCubemap(camera.renderTarget.texture);
      this.cubes.set(id, { camera, prefiltered });
      this.rooms[id] = { box, envMap: prefiltered.texture, grid: emptyGrid(box) };
    }
  }

  /** Something in the museum changed: capture again on a coming frame. */
  invalidate() {
    this.dirty = true;
  }

  /** Starts a capture when something changed. Call once per frame. */
  update(scene: THREE.Scene) {
    if (!this.dirty) return;
    this.dirty = false;
    const generation = ++this.generation;
    this.capture(scene, generation).catch((error) => {
      // Leaving the museum takes away what is being read back.
      if (generation === this.generation) throw error;
    });
  }

  /** The diffuse light at floor point (x, z) of `room`, blended from the nearest irradiance probes into `out`. */
  sample(room: RoomId, x: number, z: number, out: THREE.Vector3[]) {
    const grid = this.rooms[room]?.grid;
    if (!grid) return;
    const [i, u] = cell(grid.xs, x);
    const [j, v] = cell(grid.zs, z);
    const columns = grid.xs.length;
    const corners: [number, number][] = [
      [j * columns + i, (1 - u) * (1 - v)],
      [j * columns + i + 1, u * (1 - v)],
      [(j + 1) * columns + i, (1 - u) * v],
      [(j + 1) * columns + i + 1, u * v],
    ];
    for (let k = 0; k < 9; k += 1) {
      out[k].set(0, 0, 0);
      for (const [index, weight] of corners) {
        if (weight > 0) out[k].addScaledVector(grid.probes[index].coefficients[k], weight);
      }
    }
  }

  dispose() {
    this.generation += 1;
    this.cubes.forEach(({ camera, prefiltered }) => {
      camera.renderTarget.dispose();
      prefiltered.dispose();
    });
    for (const camera of this.shCameras) camera.renderTarget.dispose();
    this.pmrem.dispose();
  }

  /** Recaptures every room's light over the coming frames. Stops when a newer capture starts. */
  private async capture(scene: THREE.Scene, generation: number) {
    // Twice: a room that just came in still reflects what was there before it, and the second pass sees it as it is.
    for (let pass = 0; pass < 2; pass += 1) {
      for (const id of BAKED_ROOMS) {
        await nextFrame();
        if (generation !== this.generation) return;
        this.captureProbe(scene, id);
      }
    }
    await this.captureGrids(scene, generation);
  }

  /** Renders a room's reflection probe and prefilters it into the same texture. */
  private captureProbe(scene: THREE.Scene, id: RoomId) {
    const { camera, prefiltered } = this.cubes.get(id)!;
    this.withHidden(() => {
      camera.update(this.gl, scene);
      this.pmrem.fromCubemap(camera.renderTarget.texture, prefiltered);
    });
  }

  /** Rebuilds every room's irradiance grid over the coming frames, then swaps it in. Stops when a newer capture starts. */
  private async captureGrids(scene: THREE.Scene, generation: number) {
    // Once you are walking around, one at a time, so no frame has more than one to draw.
    const cameras = this.settled ? this.shCameras.slice(0, 1) : this.shCameras;
    for (const id of BAKED_ROOMS) {
      const room = this.rooms[id]!;
      const next = emptyGrid(room.box);
      const at = (index: number) => [next.xs[index % next.xs.length], next.zs[Math.floor(index / next.xs.length)]] as const;
      // A probe on a piece's stand would see the inside of the piece: it takes its neighbours' light instead.
      const onStand = next.probes.map((_, index) => Boolean(standAt(id, ...at(index))));
      const waiting = Array.from(next.probes.keys()).filter((index) => !onStand[index]);
      const captureWaiting = async (camera: THREE.CubeCamera) => {
        for (let index = waiting.shift(); index !== undefined; index = waiting.shift()) {
          await nextFrame();
          if (generation !== this.generation) return;
          const [x, z] = at(index);
          camera.position.set(x, SH_HEIGHT, z);
          this.withHidden(() => camera.update(this.gl, scene));
          next.probes[index].copy((await LightProbeGenerator.fromCubeRenderTarget(this.gl, camera.renderTarget)).sh);
        }
      };
      await Promise.all(cameras.map(captureWaiting));
      if (generation !== this.generation) return;
      fillFromNeighbours(next, onStand);
      room.grid = next;
      this.version += 1;
    }
    if (generation === this.generation) this.settled = true;
  }

  /** Runs `capture` with the hidden objects out of sight and the mirror off. */
  private withHidden(capture: () => void) {
    const shown = Array.from(this.hidden).filter((object) => object.visible);
    const mirrorOn = this.mirrorOn.value;
    const { autoClear } = this.gl;
    for (const object of shown) object.visible = false;
    this.mirrorOn.value = 0;
    // The effects turn this off for good, and a probe would be drawn over the last one.
    this.gl.autoClear = true;
    capture();
    this.gl.autoClear = autoClear;
    this.mirrorOn.value = mirrorOn;
    for (const object of shown) object.visible = true;
  }
}

/** The stand of a 3D piece in `room` that point (x, z) lies on, if any. */
function standAt(room: RoomId, x: number, z: number) {
  return STANDS.find((stand) => stand.room === room && Math.abs(x - stand.x) < stand.w / 2 && Math.abs(z - stand.z) < stand.d / 2);
}

/** Gives each `skipped` probe the mean of its captured neighbours along x and z. */
function fillFromNeighbours(grid: ShGrid, skipped: boolean[]) {
  const columns = grid.xs.length;
  grid.probes.forEach((probe, index) => {
    if (!skipped[index]) return;
    const [i, j] = [index % columns, Math.floor(index / columns)];
    const neighbours = [[i - 1, j], [i + 1, j], [i, j - 1], [i, j + 1]]
      .filter(([a, b]) => a >= 0 && a < columns && b >= 0 && b < grid.zs.length && !skipped[b * columns + a])
      .map(([a, b]) => grid.probes[b * columns + a]);
    for (const neighbour of neighbours) probe.add(neighbour);
    if (neighbours.length) probe.scale(1 / neighbours.length);
  });
}

/** A grid over the room's floor at SH_SPACING, every probe dark until captured. */
function emptyGrid(box: ProbeBox): ShGrid {
  const xs = spaced(box.min.x, box.max.x);
  const zs = spaced(box.min.z, box.max.z);
  return { xs, zs, probes: Array.from({ length: xs.length * zs.length }, () => new THREE.SphericalHarmonics3()) };
}

/** Evenly spaced points about SH_SPACING apart, from just inside `from` to just inside `to`. */
function spaced(from: number, to: number): number[] {
  const [first, last] = [from + SH_MARGIN, to - SH_MARGIN];
  const steps = Math.max(1, Math.round((last - first) / SH_SPACING));
  return Array.from({ length: steps + 1 }, (_, index) => first + ((last - first) * index) / steps);
}

/** The grid cell index below `value` and how far along the cell it is, clamped to the grid. */
function cell(points: number[], value: number): [number, number] {
  if (points.length === 1 || value <= points[0]) return [0, 0];
  const last = points.length - 1;
  if (value >= points[last]) return [last - 1, 1];
  const step = points[1] - points[0];
  const index = Math.min(last - 1, Math.floor((value - points[0]) / step));
  return [index, (value - points[index]) / step];
}

/** Resolves on the next animation frame. */
function nextFrame() {
  return new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
}
