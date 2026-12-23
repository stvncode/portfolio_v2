import type * as THREE from "three";

/** Milliseconds of texture uploads in a frame before the rest wait for the next one: one print or lightmap. */
const UPLOAD_BUDGET = 1;

// All uploads take turns, whoever asks for them, so two never fill the same frame.
let queue: Promise<void> = Promise.resolve();
/** When this frame's uploads began. */
let since = -Infinity;

/** Sends a texture to the GPU on a coming frame that has room for it, and resolves once it is there. */
export function upload(gl: THREE.WebGLRenderer, texture: THREE.Texture): Promise<void> {
  queue = queue.then(async () => {
    if (performance.now() - since > UPLOAD_BUDGET) {
      await nextFrame();
      since = performance.now();
    }
    gl.initTexture(texture);
  });
  return queue;
}

/** Resolves on the next animation frame. */
function nextFrame() {
  return new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
}
