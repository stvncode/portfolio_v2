"use client";

import { useFrame, useLoader } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { MANIFEST } from "./manifest";
import { useWorld } from "./world";

/** Inside the camera's far plane from anywhere; the shader only uses the view direction, so the sky stays at infinity. */
const RADIUS = 100;

/**
 * The clear sky behind the glass. The bake wrote it as Cycles' camera saw it, already through AgX, so the shader
 * undoes three's AgX: once the frame is tone-mapped, the sky looks as it does in the reference renders.
 */
export function Sky() {
  const texture = useLoader(THREE.TextureLoader, MANIFEST.sky);
  const { mirror } = useWorld();
  const mesh = useRef<THREE.Mesh>(null);
  const material = useMemo(() => {
    texture.colorSpace = THREE.SRGBColorSpace;
    // Where the panorama's two ends meet, mipmaps would draw a thin line in its average colour.
    texture.generateMipmaps = false;
    texture.minFilter = THREE.LinearFilter;
    return new THREE.ShaderMaterial({
      uniforms: { sky: { value: texture } },
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      side: THREE.BackSide,
      depthWrite: false,
    });
  }, [texture]);

  useEffect(() => {
    const dome = mesh.current;
    if (!dome) return;
    mirror.hidden.add(dome);
    return () => {
      mirror.hidden.delete(dome);
      material.dispose();
    };
  }, [mirror, material]);

  useFrame(({ camera }) => mesh.current?.position.copy(camera.position));

  return (
    <mesh ref={mesh} material={material} renderOrder={-1} frustumCulled={false}>
      <sphereGeometry args={[RADIUS, 32, 16]} />
    </mesh>
  );
}

const VERTEX = /* glsl */ `
varying vec3 vWorld;
void main() {
  vec4 world = modelMatrix * vec4( position, 1.0 );
  vWorld = world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

// The constants are three's AgX (tonemapping_pars_fragment), run backwards.
const FRAGMENT = /* glsl */ `
#include <common>
uniform sampler2D sky;
varying vec3 vWorld;

const mat3 SRGB_TO_REC2020 = mat3(
  vec3( 0.6274, 0.0691, 0.0164 ), vec3( 0.3293, 0.9195, 0.0880 ), vec3( 0.0433, 0.0113, 0.8956 ) );
const mat3 REC2020_TO_SRGB = mat3(
  vec3( 1.6605, - 0.1246, - 0.0182 ), vec3( - 0.5876, 1.1329, - 0.1006 ), vec3( - 0.0728, - 0.0083, 1.1187 ) );
const mat3 AGX_INSET = mat3(
  vec3( 0.856627153315983, 0.137318972929847, 0.11189821299995 ),
  vec3( 0.0951212405381588, 0.761241990602591, 0.0767994186031903 ),
  vec3( 0.0482516061458583, 0.101439036467562, 0.811302368396859 ) );
const mat3 AGX_OUTSET = mat3(
  vec3( 1.1271005818144368, - 0.1413297634984383, - 0.14132976349843826 ),
  vec3( - 0.11060664309660323, 1.157823702216272, - 0.11060664309660294 ),
  vec3( - 0.016493938717834573, - 0.016493938717834257, 1.2519364065950405 ) );
const float AGX_MIN_EV = - 12.47393;
const float AGX_MAX_EV = 4.026069;
// Display white has no finite inverse, so the brightest sky stops just short of it.
const float WHITE = 0.97;

vec3 agxContrast( vec3 x ) {
  vec3 x2 = x * x;
  vec3 x4 = x2 * x2;
  return 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + 0.4298 * x2 + 0.1191 * x - 0.00232;
}

vec3 inverseAgX( vec3 display ) {
  vec3 color = pow( max( SRGB_TO_REC2020 * min( display, vec3( WHITE ) ), 0.0 ), vec3( 1.0 / 2.2 ) );
  color = clamp( inverse( AGX_OUTSET ) * color, 0.0, 1.0 );
  // The contrast curve rises steadily on 0..1, so bisection inverts it.
  vec3 low = vec3( 0.0 );
  vec3 high = vec3( 1.0 );
  for ( int i = 0; i < 16; i ++ ) {
    vec3 middle = ( low + high ) * 0.5;
    vec3 below = step( agxContrast( middle ), color );
    low = mix( low, middle, below );
    high = mix( middle, high, below );
  }
  color = exp2( mix( vec3( AGX_MIN_EV ), vec3( AGX_MAX_EV ), ( low + high ) * 0.5 ) );
  return max( REC2020_TO_SRGB * ( inverse( AGX_INSET ) * color ), 0.0 );
}

void main() {
  vec3 direction = normalize( vWorld - cameraPosition );
  vec2 uv = vec2( atan( direction.z, direction.x ) * RECIPROCAL_PI2 + 0.5, asin( clamp( direction.y, - 1.0, 1.0 ) ) * RECIPROCAL_PI + 0.5 );
  gl_FragColor = vec4( inverseAgX( texture2D( sky, uv ).rgb ), 1.0 );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
