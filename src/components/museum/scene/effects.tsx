"use client";

import { Bloom, EffectComposer } from "@react-three/postprocessing";

const MULTISAMPLING = 4;
/** Only what is brighter than white glows: neon, skylight glass, lamps. Lit walls and screenshots stay under it. */
const BLOOM = { luminanceThreshold: 0.92, intensity: 0.6, radius: 0.7, levels: 6 } as const;

/** Soft bloom on everything that gives off light. Loaded on its own, so devices without bloom never fetch it. */
export default function Effects() {
  return (
    <EffectComposer multisampling={MULTISAMPLING}>
      <Bloom mipmapBlur {...BLOOM} />
    </EffectComposer>
  );
}
