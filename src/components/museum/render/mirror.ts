import * as THREE from "three";
import { Reflector } from "three/examples/jsm/objects/Reflector.js";
import { type MirrorUniforms, SOLID_LEAVES } from "./materials";

/** Pushes the mirror's clip plane a little under the floor, so the floor's own edges don't flicker in and out. */
const CLIP_BIAS = 0.002;

const clearColor = new THREE.Color();
const frustum = new THREE.Frustum();
const viewProjection = new THREE.Matrix4();

/**
 * The planar reflection in polished floors: one mirror at floor level that renders the scene from below for the
 * main camera. Floor materials sample it through `uniforms` and fall back to their probe where it saw nothing.
 */
export class Mirror {
  readonly uniforms: MirrorUniforms;
  /** The meshes that show the reflection; they are left out of it. */
  readonly floors = new Set<THREE.Mesh>();
  /** Also left out: what isn't in the room, like the sky behind the glass. */
  readonly hidden = new Set<THREE.Object3D>();
  enabled = false;

  private readonly reflector: Reflector;
  private readonly fromWorld: THREE.Matrix4;

  constructor() {
    this.reflector = new Reflector(new THREE.PlaneGeometry(), { textureWidth: 1, textureHeight: 1, clipBias: CLIP_BIAS, multisample: 0 });
    this.reflector.rotation.x = -Math.PI / 2;
    this.reflector.updateMatrixWorld();
    // The reflector's texture matrix maps mirror-local positions; the floors give world positions.
    this.fromWorld = this.reflector.matrixWorld.clone().invert();
    const texture = this.reflector.getRenderTarget().texture;
    texture.generateMipmaps = true;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    this.uniforms = { tMirror: { value: texture }, mirrorMatrix: { value: new THREE.Matrix4() }, mirrorOn: { value: 0 } };
  }

  setSize(width: number, height: number) {
    this.reflector.getRenderTarget().setSize(Math.max(1, Math.round(width)), Math.max(1, Math.round(height)));
  }

  /** Renders the reflection for `camera`, unless the mirror is off or no floor is in view. */
  render(gl: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) {
    this.uniforms.mirrorOn.value = 0;
    if (!this.enabled || !this.floorInView(camera)) return;
    const shown = [...Array.from(this.floors), ...Array.from(this.hidden)].filter((object) => object.visible);
    for (const object of shown) object.visible = false;
    const alpha = gl.getClearAlpha();
    gl.getClearColor(clearColor);
    // No background: where the mirror sees nothing, alpha stays 0 and the floor keeps its probe.
    gl.setClearColor(0x000000, 0);
    const render = this.reflector.onBeforeRender as unknown as (gl: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) => void;
    SOLID_LEAVES.value = 1;
    render(gl, scene, camera);
    SOLID_LEAVES.value = 0;
    gl.setClearColor(clearColor, alpha);
    for (const object of shown) object.visible = true;
    const textureMatrix = (this.reflector.material as THREE.ShaderMaterial).uniforms.textureMatrix.value as THREE.Matrix4;
    this.uniforms.mirrorMatrix.value.multiplyMatrices(textureMatrix, this.fromWorld);
    this.uniforms.mirrorOn.value = 1;
  }

  dispose() {
    this.reflector.dispose();
  }

  /** True when any floor is inside the camera's view. */
  private floorInView(camera: THREE.Camera) {
    viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(viewProjection);
    return Array.from(this.floors).some((floor) => frustum.intersectsObject(floor));
  }
}
