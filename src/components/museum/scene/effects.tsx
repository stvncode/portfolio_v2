"use client";

import { Bloom, EffectComposer, HueSaturation, N8AO, ToneMapping, Vignette, wrapEffect } from "@react-three/postprocessing";
import { Effect, type EffectComposer as Composer, ToneMappingMode } from "postprocessing";
import { memo, useCallback, useRef } from "react";
import { HalfFloatType, SRGBColorSpace, Uniform } from "three";

/** MSAA rather than SMAA: the hair's alpha-to-coverage needs real samples. */
const MULTISAMPLING = 4;
/**
 * Contact shadows, mostly to ground the people: the bake already holds the room's occlusion. Half resolution with
 * depth-aware upsampling: at full resolution its scattered depth reads cost more than the rest of a Retina frame.
 */
const AO = { aoRadius: 0.8, distanceFalloff: 0.4, intensity: 1.5, halfRes: true } as const;
/** Only what is brighter than display white glows: the sky through the glass, sun patches, lamps. */
const BLOOM = { luminanceThreshold: 2.5, luminanceSmoothing: 0.4, intensity: 0.25, radius: 0.75, levels: 6 } as const;
const VIGNETTE = { offset: 0.35, darkness: 0.35 } as const;
/** AgX on its own is flat; contrast and a little colour, like a camera's standard picture style. */
const GRADE = { contrast: 0.5, saturation: 0.1 } as const;

/**
 * The photographic finish: ambient occlusion when `ao` is on, bloom, AgX tone mapping, a light grade and a faint vignette.
 * Loaded on its own, so phones without post-processing never fetch it.
 */
function Effects({ ao }: { ao: boolean }) {
  const composerRef = useComposerRef();
  return (
    // Keyed so a tier change rebuilds the chain in order, with or without the occlusion pass in front.
    <EffectComposer ref={composerRef} key={String(ao)} multisampling={MULTISAMPLING} frameBufferType={HalfFloatType}>
      <>{ao && <N8AO quality="medium" {...AO} />}</>
      <Bloom mipmapBlur {...BLOOM} />
      <ToneMapping mode={ToneMappingMode.AGX} />
      <Contrast contrast={GRADE.contrast} />
      <HueSaturation saturation={GRADE.saturation} />
      <Vignette {...VIGNETTE} />
    </EffectComposer>
  );
}

// The composer rebuilds its passes, buffers and shaders whenever its children re-render, so only `ao` may re-render it.
export default memo(Effects);

/** A ref that trims each composer's buffers and disposes it once it is replaced or gone. */
function useComposerRef() {
  const current = useRef<Composer | null>(null);
  return useCallback((composer: Composer | null) => {
    if (composer) {
      // Only the occlusion pass writes the output buffer, and only a full-screen quad: samples and depth would go unused.
      composer.outputBuffer.samples = 0;
      composer.outputBuffer.depthBuffer = false;
    } else {
      // @react-three/postprocessing leaves this to its user, and the multisampled buffers are large.
      current.current?.dispose();
    }
    current.current = composer;
  }, []);
}

/**
 * Contrast as an S-curve in display space, `contrast` of the way to a smoothstep. Black and white stay put: a linear
 * stretch pushes the darkest pixels below zero, and the pass turns those into white when it decodes them.
 */
class ContrastEffect extends Effect {
  constructor({ contrast = 0 } = {}) {
    super("ContrastEffect", CONTRAST_SHADER, { uniforms: new Map([["contrast", new Uniform(contrast)]]) });
    this.inputColorSpace = SRGBColorSpace;
  }
}

const CONTRAST_SHADER = `
uniform float contrast;
void mainImage( const in vec4 inputColor, const in vec2 uv, out vec4 outputColor ) {
  vec3 color = clamp( inputColor.rgb, 0.0, 1.0 );
  outputColor = vec4( mix( color, color * color * ( 3.0 - 2.0 * color ), contrast ), inputColor.a );
}`;

const Contrast = wrapEffect(ContrastEffect);
