"use client";

import { useGLTF } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { clone } from "three/examples/jsm/utils/SkeletonUtils.js";
import { ROOMS } from "@/lib/museum/plan";
import { type RoomId, roomAt } from "@/lib/museum/space";
import { gpuTextures } from "../render/gpu-textures";
import { MANIFEST } from "../render/manifest";
import { patchMaterial } from "../render/materials";
import { useWorld } from "../render/world";

/** Hair cards more opaque than this write depth, through alpha-to-coverage. */
const HAIR_CUTOFF = 0.6;
const FADE = 0.25;
const BLOB_SIZE = 64;

export type ClipSet = "core" | "life";

export interface PersonOptions {
  /** Which clip files to load: `core` (idle and the gaits) or `life` too. */
  sets: ClipSet[];
  /** The 512 textures for phones. */
  small: boolean;
  /** Soft hair edges: a blended fringe over the alpha-to-coverage core. Needs MSAA. */
  softHair: boolean;
}

export interface Person {
  /** Put it straight in the scene and move it in world coordinates. The avatar stands on its origin, facing +z. */
  root: THREE.Group;
  /** Cross-fades to a clip and returns its action. With `sync`, it starts at the same point of its cycle as the last. */
  play(name: string, options?: { fade?: number; sync?: boolean }): THREE.AnimationAction;
  /** Puts `object` in the frame of the named bone, lit and shadowed like the person. Its materials become the person's. */
  hold(bone: string, object: THREE.Object3D): void;
}

/**
 * A Rocketbox person from the bake, animated with the shared clips of their gender. Each frame it takes its diffuse
 * light from the irradiance grid where it stands and its reflections from that room's probe, so it sits in the baked light.
 */
export function usePerson(id: string, { sets, small, softHair }: PersonOptions): Person {
  const avatar = MANIFEST.people.avatars[id];
  const gl = useThree((state) => state.gl);
  const model = useGLTF(small ? avatar.srcSmall : avatar.src, false, true, gpuTextures(gl));
  const clips = useGLTF(
    sets.map((set) => MANIFEST.people.clips[avatar.gender][set]),
    false,
    true,
  );
  const { lighting } = useWorld();
  const room = useRef<RoomId>("hall");
  const person = useMemo(
    () => build(model.scene, clips.flatMap((file) => file.animations), softHair),
    [model, clips, softHair],
  );

  useEffect(() => {
    lighting.hidden.add(person.root);
    return () => {
      lighting.hidden.delete(person.root);
      person.dispose();
    };
  }, [lighting, person]);

  useFrame((_, delta) => {
    const { x, z } = person.root.position;
    room.current = roomAt(ROOMS, x, z, room.current);
    const probes = lighting.rooms[room.current];
    if (probes) {
      person.light(probes.envMap);
      lighting.sample(room.current, x, z, person.sh);
    }
    person.mixer.update(delta);
  });

  return person;
}

/** A soft round shadow on the floor under a person. */
export function BlobShadow({ radius = 0.45, opacity = 0.5 }: { radius?: number; opacity?: number }) {
  const map = useMemo(blobTexture, []);
  useEffect(() => () => map.dispose(), [map]);
  return (
    <mesh rotation-x={-Math.PI / 2} position-y={0.012} renderOrder={2}>
      <planeGeometry args={[radius * 2, radius * 2]} />
      <meshBasicMaterial color="#000000" map={map} transparent opacity={opacity} depthWrite={false} />
    </mesh>
  );
}

/** The avatar cloned with its own materials, hair set up, and a mixer with every clip ready. */
function build(scene: THREE.Object3D, clips: THREE.AnimationClip[], softHair: boolean) {
  const root = clone(scene) as THREE.Group;
  const sh = Array.from({ length: 9 }, () => new THREE.Vector3());
  const materials: THREE.MeshStandardMaterial[] = [];
  const hair: THREE.SkinnedMesh[] = [];
  root.traverse((object) => {
    if (!(object instanceof THREE.SkinnedMesh)) return;
    object.frustumCulled = false;
    object.castShadow = object.receiveShadow = true;
    object.material = dress(object.material, sh);
    materials.push(object.material);
    if (object.material.transparent) hair.push(object);
  });
  for (const mesh of hair) {
    const fringe = setUpHair(mesh, softHair, sh);
    if (fringe) materials.push(fringe);
  }

  const mixer = new THREE.AnimationMixer(root);
  const actions = new Map(clips.map((clip) => [clip.name, mixer.clipAction(clip)]));
  let current: THREE.AnimationAction | null = null;
  let envMap: THREE.Texture | null = null;

  return {
    root,
    sh,
    mixer,
    play(name: string, { fade = FADE, sync = false } = {}) {
      const next = actions.get(name);
      if (!next) throw new Error(`Museum person has no clip "${name}"`);
      if (next === current) return next;
      next.reset().play();
      if (current) {
        if (sync) next.time = (current.time / current.getClip().duration) * next.getClip().duration;
        current.crossFadeTo(next, fade, false);
      }
      current = next;
      return next;
    },
    hold(bone: string, object: THREE.Object3D) {
      object.traverse((part) => {
        if (!(part instanceof THREE.Mesh)) return;
        const dressed = [part.material].flat().map((material) => dress(material, sh));
        part.material = dressed.length === 1 ? dressed[0] : dressed;
        part.castShadow = part.receiveShadow = true;
        materials.push(...dressed);
      });
      root.getObjectByName(bone)!.add(object);
    },
    /** Reflections from `map`, the probe of the room the person is in. */
    light(map: THREE.Texture) {
      if (map === envMap) return;
      envMap = map;
      for (const material of materials) material.envMap = map;
    },
    dispose() {
      mixer.stopAllAction();
      for (const material of materials) material.dispose();
    },
  };
}

/** The avatar's own copy of a material, lit by the person's spherical harmonics. */
function dress(source: THREE.Material | THREE.Material[], sh: THREE.Vector3[]): THREE.MeshStandardMaterial {
  const material = (source as THREE.MeshStandardMaterial).clone();
  patchMaterial(material, { sh });
  return material;
}

/** Hair cards: an alpha-to-coverage core that writes depth, plus, with `soft`, a blended fringe drawn after it. */
function setUpHair(mesh: THREE.SkinnedMesh, soft: boolean, sh: THREE.Vector3[]) {
  const core = mesh.material as THREE.MeshStandardMaterial;
  const fringe = core.clone();
  core.transparent = false;
  core.depthWrite = true;
  core.alphaTest = HAIR_CUTOFF;
  core.alphaToCoverage = true;
  if (!soft) return null;
  fringe.depthWrite = false;
  patchMaterial(fringe, { sh });
  const edge = new THREE.SkinnedMesh(mesh.geometry, fringe);
  edge.bind(mesh.skeleton, mesh.bindMatrix);
  edge.frustumCulled = false;
  edge.receiveShadow = true;
  edge.renderOrder = 1;
  mesh.parent?.add(edge);
  return fringe;
}

/** A radial falloff from black to clear. */
function blobTexture() {
  const data = new Uint8Array(BLOB_SIZE * BLOB_SIZE * 4);
  for (let y = 0; y < BLOB_SIZE; y += 1) {
    for (let x = 0; x < BLOB_SIZE; x += 1) {
      const distance = Math.hypot(x + 0.5 - BLOB_SIZE / 2, y + 0.5 - BLOB_SIZE / 2) / (BLOB_SIZE / 2);
      const falloff = THREE.MathUtils.clamp(1 - distance, 0, 1);
      data[(y * BLOB_SIZE + x) * 4 + 3] = Math.round(255 * falloff * falloff);
    }
  }
  const texture = new THREE.DataTexture(data, BLOB_SIZE, BLOB_SIZE);
  texture.needsUpdate = true;
  return texture;
}
