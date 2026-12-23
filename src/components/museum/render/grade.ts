import { CustomToneMapping, ShaderChunk } from "three";

/** AgX on its own is flat; contrast and a little colour, like a camera's standard picture style. */
export const GRADE = { contrast: 0.5, saturation: 0.1 } as const;

/** AgX with the grade, for the renderer of tiers without post-processing: the same tones as the effects of the others. */
export const GRADED_AGX = CustomToneMapping;

// three's hook for a tone mapping of your own is this empty function. The contrast is an S-curve in display space, the
// saturation works in linear light.
ShaderChunk.tonemapping_pars_fragment = ShaderChunk.tonemapping_pars_fragment.replace(
  "vec3 CustomToneMapping( vec3 color ) { return color; }",
  /* glsl */ `vec3 CustomToneMapping( vec3 color ) {
    color = pow( AgXToneMapping( color ), vec3( 1.0 / 2.2 ) );
    color = pow( mix( color, color * color * ( 3.0 - 2.0 * color ), ${GRADE.contrast} ), vec3( 2.2 ) );
    float average = ( color.r + color.g + color.b ) / 3.0;
    return saturate( mix( vec3( average ), color, ${1 / (1 - GRADE.saturation)} ) );
  }`,
);
