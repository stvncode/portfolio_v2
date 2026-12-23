"use client";

import { useThree } from "@react-three/fiber";
import { type ReactNode, useEffect, useRef, useState } from "react";
import * as THREE from "three";

/** Milliseconds of texture uploads in a frame before the rest wait for the next one: one print or lightmap. */
const UPLOAD_BUDGET = 1;

/** Shaders compiled while this is bound serve every render target: the post-processing chain, the probes, the mirror. */
const OFFSCREEN = new THREE.WebGLRenderTarget(1, 1);

// One preparation at a time, so two never upload in the same frame.
let queue: Promise<void> = Promise.resolve();

interface PreparedProps {
  children: ReactNode;
  /** Post-processing is on, so the scene only ever draws into render targets, never straight to the screen. */
  post: boolean;
  /** Called once the children show. */
  onShown?: () => void;
}

/**
 * Keeps what streams in after the cover hidden until it can draw without a hitch, then shows it: its textures go to
 * the GPU a few per frame while its shaders compile in the background.
 */
export function Prepared({ children, post, onShown }: PreparedProps) {
  const gl = useThree((state) => state.gl);
  const camera = useThree((state) => state.camera);
  const scene = useThree((state) => state.scene);
  const group = useRef<THREE.Group>(null);
  const [shown, setShown] = useState(false);

  useEffect(() => {
    let live = true;
    // A failed preparation still shows its children: they only draw slower the first time.
    const done = queue.then(() => prepare(gl, group.current!, camera, scene, post)).catch(console.error);
    queue = done;
    void done.then(() => {
      if (live) setShown(true);
    });
    return () => {
      live = false;
    };
  }, [gl, camera, scene, post]);

  useEffect(() => {
    if (shown) onShown?.();
  }, [shown, onShown]);

  return (
    <group ref={group} visible={shown}>
      {children}
    </group>
  );
}

/** Uploads the object's textures within the frame budget, and resolves once its shaders have compiled too. */
async function prepare(gl: THREE.WebGLRenderer, object: THREE.Object3D, camera: THREE.Camera, scene: THREE.Scene, post: boolean) {
  const compiled = compile(gl, object, camera, scene, OFFSCREEN);
  // Mounting and compiling fill this frame.
  await nextFrame();
  let since = performance.now();
  for (const texture of texturesOf(object)) {
    if (performance.now() - since > UPLOAD_BUDGET) {
      await nextFrame();
      since = performance.now();
    }
    gl.initTexture(texture);
  }
  await compiled;
  if (!post) await compile(gl, object, camera, scene, null);
}

/** Compiles the object's shaders for drawing into `target`, null for the screen, without blocking. */
function compile(gl: THREE.WebGLRenderer, object: THREE.Object3D, camera: THREE.Camera, scene: THREE.Scene, target: THREE.WebGLRenderTarget | null) {
  const current = gl.getRenderTarget();
  gl.setRenderTarget(target);
  const compiled = gl.compileAsync(object, camera, scene);
  gl.setRenderTarget(current);
  return compiled;
}

/** The textures the object's meshes draw with, except render targets' textures, which have nothing to upload. */
function texturesOf(object: THREE.Object3D): THREE.Texture[] {
  const textures = new Set<THREE.Texture>();
  object.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;
    for (const material of [child.material].flat() as THREE.Material[]) {
      for (const value of Object.values(material)) {
        if (value instanceof THREE.Texture && !value.isRenderTargetTexture) textures.add(value);
      }
    }
  });
  return Array.from(textures);
}

/** Resolves on the next animation frame. */
function nextFrame() {
  return new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
}
