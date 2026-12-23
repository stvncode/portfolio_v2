"use client";

import { useGLTF } from "@react-three/drei";
import { useFrame, useLoader } from "@react-three/fiber";
import { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import contributors from "@/data/museum-contributors.json";
import { SHOTS } from "@/data/museum-shots";
import { LAMP_COLOR, portraitName } from "@/lib/museum/plan";
import type { RoomId } from "@/lib/museum/space";
import { DecodedTextureLoader } from "../render/decoded-texture-loader";
import { MANIFEST } from "../render/manifest";
import { MIRROR_STRENGTH, patchMaterial, prepareLightmap, roomMaterial, textureSetsOf, textureUrls, toMaps } from "../render/materials";
import { TEXT_PREFIX, textCardTexture } from "../render/text-cards";
import { useWorld } from "../render/world";
import { Print } from "./print";
import { Skyline } from "./skyline";
import { TreeLamps } from "./tree-lamps";

/** How brightly a switched-on lamp's shades glow, before exposure: enough to bloom a little. */
const LAMP_GLOW = 3;
/** What the names of the Christmas tree's parts start with. */
const TREE_PREFIX = "tree_";

interface RoomProps {
  id: RoomId;
  /** Phone-size lightmaps and textures. */
  small: boolean;
  anisotropy: number;
}

/**
 * One baked room: its geometry with the shared materials, its lightmaps, its probe, its prints and its scanned models.
 * It suspends until all of them have loaded, so it never shows up half dressed.
 */
export function Room({ id, small, anisotropy }: RoomProps) {
  const baked = MANIFEST.rooms[id]!;
  const { scene } = useGLTF(baked.glb, false, true);
  const lightmaps = useLoader(
    DecodedTextureLoader,
    baked.lightmaps.map((lightmap) => (small ? lightmap.srcSmall : lightmap.src)),
  );
  const sets = useMemo(() => textureSetsOf(planMaterials(scene)), [scene]);
  const urls = useMemo(() => textureUrls(sets, small), [sets, small]);
  const textures = useLoader(THREE.TextureLoader, urls);
  const prints = useMemo(() => printsOf(scene, small), [scene, small]);
  const shots = useLoader(DecodedTextureLoader, prints.map((print) => print.src));
  const models = useGLTF(baked.props ? [baked.props] : [], false, true);
  const { lighting, mirror } = useWorld();

  // Built during render, so the prints below can dress their canvas before the effect puts the materials on.
  const materials = useMemo(() => {
    lightmaps.forEach(prepareLightmap);
    const maps = toMaps(sets, urls, textures, anisotropy);
    const { envMap, box } = lighting.rooms[id]!;
    const look = { lightmaps, scales: baked.lightmaps.map((lightmap) => lightmap.scale), envMap, box, mirror: mirror.uniforms };
    const shared = new Map<string, THREE.MeshStandardMaterial>();
    const byMesh = new Map<THREE.Mesh, THREE.MeshStandardMaterial>();
    scene.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      const name: string = (object.userData.planMaterial ??= object.material.name);
      const atlas = extrasOf(object).lightmap as number | undefined;
      const key = `${name}|${atlas}`;
      if (!shared.has(key)) {
        const material = roomMaterial(name, atlas, maps, look);
        if (name.startsWith(TEXT_PREFIX)) material.map = textCardTexture(name, id, anisotropy, small);
        shared.set(key, material);
      }
      byMesh.set(object, shared.get(key)!);
    });
    return byMesh;
  }, [scene, lightmaps, sets, urls, textures, anisotropy, baked, id, small, lighting, mirror]);
  const brass = useMemo(() => Array.from(materials.values()).find((material) => material.name === "brass"), [materials]);

  useLayoutEffect(() => {
    const floors: THREE.Mesh[] = [];
    materials.forEach((material, mesh) => {
      mesh.material = material;
      if (MIRROR_STRENGTH[material.name]) floors.push(mesh);
    });
    for (const floor of floors) mirror.floors.add(floor);
    return () => {
      for (const floor of floors) mirror.floors.delete(floor);
      new Set(materials.values()).forEach((material) => {
        if (material.name.startsWith(TEXT_PREFIX)) material.map?.dispose();
        material.dispose();
      });
    };
  }, [materials, mirror]);

  return (
    <>
      <primitive object={scene} />
      {prints.map(({ mesh, full }, index) => (
        <Print key={mesh.uuid} mesh={mesh} material={materials.get(mesh)!} texture={shots[index]} full={full} anisotropy={anisotropy} />
      ))}
      {models.map(({ scene: props }) => (
        <Props key={props.uuid} id={id} scene={props} />
      ))}
      {id === "contributors" && <Skyline material={brass!} />}
    </>
  );
}

/** The scanned models of a room and the Christmas tree, lit by the irradiance grid where they stand and by the room's probe. */
function Props({ id, scene }: { id: RoomId; scene: THREE.Object3D }) {
  const { lighting } = useWorld();
  const receivers = useRef<{ at: THREE.Vector3; sh: THREE.Vector3[] }[]>([]);
  const version = useRef(-1);
  const treeLamps = useMemo(() => scene.getObjectByName(`${TREE_PREFIX}lamps`), [scene]);

  useLayoutEffect(() => {
    const { envMap } = lighting.rooms[id]!;
    scene.updateMatrixWorld(true);
    const list: { at: THREE.Vector3; sh: THREE.Vector3[] }[] = [];
    scene.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      const sh = Array.from({ length: 9 }, () => new THREE.Vector3());
      const material = object.material as THREE.MeshStandardMaterial;
      material.envMap = envMap;
      // The chandeliers are lit in the bake; their lamps glow to match.
      if (material.name.startsWith("lamps_")) {
        material.emissive.setRGB(...LAMP_COLOR, THREE.LinearSRGBColorSpace).multiplyScalar(LAMP_GLOW);
      }
      const leaves = material.name === `${TREE_PREFIX}needles`;
      material.alphaToCoverage = leaves;
      patchMaterial(material, { sh, leaves });
      list.push({ at: new THREE.Box3().setFromObject(object).getCenter(new THREE.Vector3()), sh });
    });
    receivers.current = list;
    version.current = -1;
  }, [scene, id, lighting]);

  // The hall's light is captured from the middle of the tree.
  useLayoutEffect(() => {
    const tree: THREE.Object3D[] = [];
    scene.traverse((object) => {
      if (object.name.startsWith(TREE_PREFIX)) tree.push(object);
    });
    for (const part of tree) lighting.hidden.add(part);
    return () => {
      for (const part of tree) lighting.hidden.delete(part);
    };
  }, [scene, lighting]);

  useFrame(() => {
    if (version.current === lighting.version) return;
    version.current = lighting.version;
    for (const { at, sh } of receivers.current) lighting.sample(id, at.x, at.z, sh);
  });

  return (
    <>
      <primitive object={scene} />
      {treeLamps instanceof THREE.Points && <TreeLamps points={treeLamps} />}
    </>
  );
}

/** The plan material names the room's meshes use. */
function planMaterials(scene: THREE.Object3D): string[] {
  const names: string[] = [];
  scene.traverse((object) => {
    if (object instanceof THREE.Mesh) names.push(object.userData.planMaterial ?? object.material.name);
  });
  return names;
}

/** Each print canvas that has a picture: a screenshot by its mesh name `exhibit_<id>__<part>_canvas`, or a contributor's portrait. */
function printsOf(scene: THREE.Object3D, small: boolean): { mesh: THREE.Mesh; src: string; full?: string }[] {
  const portraits = new Map(contributors.framed.map(({ login }, index) => [portraitName(index + 1), `/museum/portraits/${login}.webp`]));
  const prints: { mesh: THREE.Mesh; src: string; full?: string }[] = [];
  scene.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    const portrait = portraits.get(object.name);
    if (portrait) prints.push({ mesh: object, src: portrait });
    const match = /^exhibit_(.+)__(.+)_canvas$/.exec(object.name);
    if (!match) return;
    const [, exhibit, part] = match;
    const shot = SHOTS[exhibit]?.parts.find((candidate) => (candidate.name ?? "main") === part);
    if (!shot) return;
    const larger = !small && shot.src !== shot.srcSmall;
    prints.push({ mesh: object, src: shot.srcSmall, full: larger ? shot.src : undefined });
  });
  return prints;
}

/** A mesh's glTF extras: on the mesh itself, or on its node when the node holds several primitives. */
function extrasOf(mesh: THREE.Mesh): Record<string, unknown> {
  return { ...mesh.parent?.userData, ...mesh.userData };
}
