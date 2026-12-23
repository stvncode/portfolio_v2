"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { useLayoutEffect, useMemo, useState } from "react";
import * as THREE from "three";
import { EYE } from "@/lib/museum/plan";
import { softDistance } from "@/lib/museum/space";
import { useMuseum } from "../museum-context";
import { DecodedTextureLoader } from "../render/decoded-texture-loader";
import { upload } from "../render/upload";

/** The full version starts to load this many metres before the small one would look soft: time enough at a jog. */
const LEAD = 3;
/** It goes again this many metres further out, so that pacing up and down doesn't load it over and over. */
const KEEP = 2;

const loader = new DecodedTextureLoader();
// Scratch point, so the per-frame work allocates nothing.
const eyes = new THREE.Vector3();

interface PrintProps {
  mesh: THREE.Mesh;
  /** The mesh's own material: a blank card until the print is on it. */
  material: THREE.MeshStandardMaterial;
  texture: THREE.Texture;
  /** URL of the picture at full size, when `texture` is a small version of it. */
  full?: string;
  anisotropy: number;
}

/**
 * A screenshot or a portrait on its baked canvas. One with a `full` version shows that while you are near enough to see
 * the difference.
 */
export function Print({ mesh, material, texture, full, anisotropy }: PrintProps) {
  const { player } = useMuseum();
  const gl = useThree((state) => state.gl);
  const [near, setNear] = useState(false);
  const { box, pixelsPerMetre } = useMemo(() => measure(mesh, texture), [mesh, texture]);

  useLayoutEffect(() => {
    prepare(texture, anisotropy);
    const blank = material.color.clone();
    material.map = texture;
    material.color.setScalar(1);
    material.needsUpdate = true;
    return () => {
      material.map = null;
      material.color.copy(blank);
      material.needsUpdate = true;
    };
  }, [material, texture, anisotropy]);

  useFrame(({ camera, size, viewport }) => {
    if (!full) return;
    const soft = softDistance(pixelsPerMetre, size.height * viewport.dpr, (camera as THREE.PerspectiveCamera).fov);
    // A close-up starts from where you stand, ahead of the camera.
    const { x, z } = player.current;
    const distance = Math.min(box.distanceToPoint(camera.position), box.distanceToPoint(eyes.set(x, EYE, z)));
    const next = distance < soft + LEAD + (near ? KEEP : 0);
    if (next !== near) setNear(next);
  });

  useLayoutEffect(() => {
    if (!full || !near) return;
    let live = true;
    let shown: THREE.Texture | undefined;
    async function show(url: string) {
      const loaded = await loader.loadAsync(url);
      prepare(loaded, anisotropy);
      if (live) await upload(gl, loaded);
      if (!live) return loaded.dispose();
      // Both versions fit the same shader, so the material needs no update.
      material.map = shown = loaded;
    }
    show(full).catch(console.error);
    return () => {
      live = false;
      material.map = texture;
      shown?.dispose();
    };
  }, [near, full, gl, material, texture, anisotropy]);

  return null;
}

/** Sets a picture up for a canvas, whose UVs run top-down. */
function prepare(texture: THREE.Texture, anisotropy: number) {
  texture.flipY = false;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = anisotropy;
  texture.needsUpdate = true;
}

/** Where a canvas hangs, and how dense the picture on it is. Every wall runs along x or z. */
function measure(mesh: THREE.Mesh, texture: THREE.Texture) {
  mesh.updateWorldMatrix(true, false);
  const box = new THREE.Box3().setFromObject(mesh);
  const width = Math.max(box.max.x - box.min.x, box.max.z - box.min.z);
  return { box, pixelsPerMetre: texture.image.width / width };
}
