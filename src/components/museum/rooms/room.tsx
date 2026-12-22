"use client";

import { useGLTF } from "@react-three/drei";
import { useFrame, useLoader } from "@react-three/fiber";
import { Suspense, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { SHOTS } from "@/data/museum-shots";
import { LAMP_COLOR } from "@/lib/museum/plan";
import type { RoomId } from "@/lib/museum/space";
import { MANIFEST } from "../render/manifest";
import { MIRROR_STRENGTH, patchMaterial, prepareLightmap, roomMaterial, textureSetsOf, textureUrls, toMaps } from "../render/materials";
import { TEXT_PREFIX, textCardTexture } from "../render/text-cards";
import { useWorld } from "../render/world";

/** How brightly a switched-on lamp's shades glow, before exposure: enough to bloom a little. */
const LAMP_GLOW = 3;

interface RoomProps {
  id: RoomId;
  /** Phone-size lightmaps and textures. */
  small: boolean;
  anisotropy: number;
}

/** One baked room: its geometry with the shared materials, its lightmaps, its probe and its prints. */
export function Room({ id, small, anisotropy }: RoomProps) {
  const baked = MANIFEST.rooms[id]!;
  const { scene } = useGLTF(baked.glb, false, true);
  const lightmaps = useLoader(
    THREE.TextureLoader,
    baked.lightmaps.map((lightmap) => (small ? lightmap.srcSmall : lightmap.src)),
  );
  const sets = useMemo(() => textureSetsOf(planMaterials(scene)), [scene]);
  const urls = useMemo(() => textureUrls(sets, small), [sets, small]);
  const textures = useLoader(THREE.TextureLoader, urls);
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
        if (name.startsWith(TEXT_PREFIX)) material.map = textCardTexture(name, id, anisotropy);
        shared.set(key, material);
      }
      byMesh.set(object, shared.get(key)!);
    });
    return byMesh;
  }, [scene, lightmaps, sets, urls, textures, anisotropy, baked, id, lighting, mirror]);
  const prints = useMemo(() => printsOf(scene, small), [scene, small]);

  useLayoutEffect(() => {
    const floors: THREE.Mesh[] = [];
    materials.forEach((material, mesh) => {
      mesh.material = material;
      if (MIRROR_STRENGTH[material.name]) floors.push(mesh);
    });
    for (const floor of floors) mirror.floors.add(floor);
    lighting.invalidate();
    return () => {
      for (const floor of floors) mirror.floors.delete(floor);
      new Set(materials.values()).forEach((material) => {
        if (material.name.startsWith(TEXT_PREFIX)) material.map?.dispose();
        material.dispose();
      });
      lighting.invalidate();
    };
  }, [materials, lighting, mirror]);

  return (
    <>
      <primitive object={scene} />
      {prints.map(({ mesh, src }) => (
        <Suspense key={mesh.uuid} fallback={null}>
          <Print material={materials.get(mesh)!} src={src} anisotropy={anisotropy} />
        </Suspense>
      ))}
      {baked.props && (
        <Suspense fallback={null}>
          <Props id={id} src={baked.props} />
        </Suspense>
      )}
    </>
  );
}

/** A screenshot on its baked canvas. Until it loads the canvas stays a blank card. */
function Print({ material, src, anisotropy }: { material: THREE.MeshStandardMaterial; src: string; anisotropy: number }) {
  const texture = useLoader(THREE.TextureLoader, src);
  const { lighting } = useWorld();

  useLayoutEffect(() => {
    texture.flipY = false;
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = anisotropy;
    texture.needsUpdate = true;
    const blank = material.color.clone();
    material.map = texture;
    material.color.setScalar(1);
    material.needsUpdate = true;
    lighting.invalidate();
    return () => {
      material.map = null;
      material.color.copy(blank);
      material.needsUpdate = true;
    };
  }, [material, texture, anisotropy, lighting]);

  return null;
}

/** The scanned models of a room, lit by the irradiance grid where they stand and by the room's probe. */
function Props({ id, src }: { id: RoomId; src: string }) {
  const { scene } = useGLTF(src, false, true);
  const { lighting } = useWorld();
  const receivers = useRef<{ at: THREE.Vector3; sh: THREE.Vector3[] }[]>([]);
  const version = useRef(-1);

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
      patchMaterial(material, { sh });
      list.push({ at: new THREE.Box3().setFromObject(object).getCenter(new THREE.Vector3()), sh });
    });
    receivers.current = list;
    version.current = -1;
    lighting.invalidate();
    return () => lighting.invalidate();
  }, [scene, id, lighting]);

  useFrame(() => {
    if (version.current === lighting.version) return;
    version.current = lighting.version;
    for (const { at, sh } of receivers.current) lighting.sample(id, at.x, at.z, sh);
  });

  return <primitive object={scene} />;
}

/** The plan material names the room's meshes use. */
function planMaterials(scene: THREE.Object3D): string[] {
  const names: string[] = [];
  scene.traverse((object) => {
    if (object instanceof THREE.Mesh) names.push(object.userData.planMaterial ?? object.material.name);
  });
  return names;
}

/** Each print canvas that has a screenshot, by its mesh name `exhibit_<id>__<part>_canvas`. */
function printsOf(scene: THREE.Object3D, small: boolean): { mesh: THREE.Mesh; src: string }[] {
  const prints: { mesh: THREE.Mesh; src: string }[] = [];
  scene.traverse((object) => {
    const match = /^exhibit_(.+)__(.+)_canvas$/.exec(object.name);
    if (!match || !(object instanceof THREE.Mesh)) return;
    const [, exhibit, part] = match;
    const shot = SHOTS[exhibit]?.parts.find((candidate) => (candidate.name ?? "main") === part);
    if (shot) prints.push({ mesh: object, src: small ? shot.srcSmall : shot.src });
  });
  return prints;
}

/** A mesh's glTF extras: on the mesh itself, or on its node when the node holds several primitives. */
function extrasOf(mesh: THREE.Mesh): Record<string, unknown> {
  return { ...mesh.parent?.userData, ...mesh.userData };
}
