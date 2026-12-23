import type { useGLTF } from "@react-three/drei";
import type * as THREE from "three";
import { KTX2Loader } from "three/examples/jsm/loaders/KTX2Loader.js";

type ExtendLoader = NonNullable<Parameters<typeof useGLTF>[3]>;

const TRANSCODER_PATH = "/museum/basis/";
const WORKERS = 2;

/** One loader for every model: each has its own transcoder and workers. */
let shared: KTX2Loader | null = null;

/**
 * Lets `useGLTF` load models with KTX2 textures, which stay compressed on the GPU: pass it as the fourth argument,
 * with the renderer that will draw them. The first call starts fetching the transcoder.
 */
export function gpuTextures(gl: THREE.WebGLRenderer): ExtendLoader {
  return (loader) => {
    if (!shared) {
      shared = new KTX2Loader().setTranscoderPath(TRANSCODER_PATH).setWorkerLimit(WORKERS).detectSupport(gl);
      void shared.init();
    }
    loader.setKTX2Loader(shared as unknown as Parameters<typeof loader.setKTX2Loader>[0]);
  };
}
