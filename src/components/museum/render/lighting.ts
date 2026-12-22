import * as THREE from "three";
import { LightProbeGenerator } from "three/examples/jsm/lights/LightProbeGenerator.js";
import type { RoomId } from "@/lib/museum/space";
import { BAKED_ROOMS, MANIFEST } from "./manifest";
import type { ProbeBox } from "./materials";

/** Reflection probe resolution, per cube face. */
const PROBE_SIZE = 256;
/** Probes sit at eye height in the middle of their room. */
const PROBE_HEIGHT = 1.8;
/** The irradiance grid that lights the people: its face size, height above the floor and spacing in metres. */
const SH_SIZE = 32;
const SH_HEIGHT = 1.2;
const SH_SPACING = 4;
/** How far the outer probes stay in from the walls. */
const SH_MARGIN = 0.5;
/** Irradiance probes captured per frame while the grid is being rebuilt. */
const SH_PER_FRAME = 4;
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
  private readonly shCamera = new THREE.CubeCamera(NEAR, FAR, new THREE.WebGLCubeRenderTarget(SH_SIZE, { type: THREE.HalfFloatType }));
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

  /** Captures when something changed. Call once per frame, before the scene renders. */
  update(scene: THREE.Scene) {
    if (!this.dirty) return;
    this.dirty = false;
    const generation = ++this.generation;
    // Twice the first time: the second pass sees the metals and glass lit by the first.
    for (let pass = 0; pass < (this.settled ? 1 : 2); pass += 1) this.captureProbes(scene);
    void this.captureGrids(scene, generation);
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
    this.shCamera.renderTarget.dispose();
    this.pmrem.dispose();
  }

  /** Renders every room's reflection probe and prefilters it into the same texture. */
  private captureProbes(scene: THREE.Scene) {
    this.withHidden(() => {
      this.cubes.forEach(({ camera, prefiltered }) => {
        camera.update(this.gl, scene);
        this.pmrem.fromCubemap(camera.renderTarget.texture, prefiltered);
      });
    });
  }

  /** Rebuilds every room's irradiance grid over the coming frames, then swaps it in. Stops when a newer capture starts. */
  private async captureGrids(scene: THREE.Scene, generation: number) {
    for (const id of BAKED_ROOMS) {
      const room = this.rooms[id]!;
      const next = emptyGrid(room.box);
      for (let index = 0; index < next.probes.length; index += 1) {
        if (index % SH_PER_FRAME === 0) await nextFrame();
        if (generation !== this.generation) return;
        this.shCamera.position.set(next.xs[index % next.xs.length], SH_HEIGHT, next.zs[Math.floor(index / next.xs.length)]);
        this.withHidden(() => this.shCamera.update(this.gl, scene));
        next.probes[index].copy((await LightProbeGenerator.fromCubeRenderTarget(this.gl, this.shCamera.renderTarget)).sh);
      }
      room.grid = next;
      this.version += 1;
    }
    if (generation === this.generation) this.settled = true;
  }

  /** Runs `capture` with the hidden objects out of sight and the mirror off. */
  private withHidden(capture: () => void) {
    const shown = Array.from(this.hidden).filter((object) => object.visible);
    const mirrorOn = this.mirrorOn.value;
    for (const object of shown) object.visible = false;
    this.mirrorOn.value = 0;
    capture();
    this.mirrorOn.value = mirrorOn;
    for (const object of shown) object.visible = true;
  }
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
