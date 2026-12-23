"use client";

import { useFrame } from "@react-three/fiber";
import { useLayoutEffect, useMemo, useState } from "react";
import * as THREE from "three";
import { TREE_LIGHT } from "@/lib/museum/plan";

/** A lamp's glow, all across and the bulb in the middle of it, in metres. */
const GLOW = 0.24;
const BULB = 0.034;
/** How bright the bulb and the glow right around it are. The bulb is bright enough to bloom. */
const BULB_LIGHT = 6;
const GLOW_LIGHT = 0.4;
/** Lamps are drawn this much nearer, in metres, so the sprig they sit on doesn't cut into their glow. */
const LIFT = 0.05;
/** The share of its light a lamp loses and wins back as it twinkles. */
const TWINKLE = 0.45;

/** The Christmas tree's lamps, which come as bare points: each a small bright bulb in a soft glow, slowly twinkling. */
export function TreeLamps({ points }: { points: THREE.Points }) {
  const [calm] = useState(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const material = useMemo(() => lampMaterial(calm ? 0 : TWINKLE), [calm]);

  useLayoutEffect(() => {
    points.material = material;
    // The floor mirror draws them too, at its own size.
    points.onBeforeRender = (gl) => {
      material.uniforms.halfHeight.value = (gl.getRenderTarget()?.height ?? gl.domElement.height) / 2;
      material.uniformsNeedUpdate = true;
    };
    return () => material.dispose();
  }, [points, material]);

  useFrame(({ clock }) => {
    material.uniforms.time.value = clock.elapsedTime;
  });

  return null;
}

/**
 * Light added to what is behind it, sized in metres. Its alpha is 0, since the floor mirror and the ambient occlusion
 * take alpha for something solid.
 */
function lampMaterial(twinkle: number) {
  return new THREE.ShaderMaterial({
    uniforms: {
      color: { value: new THREE.Color().setRGB(...TREE_LIGHT.color, THREE.LinearSRGBColorSpace) },
      /** Half the height of the picture being drawn, in pixels. */
      halfHeight: { value: 1 },
      time: { value: 0 },
      twinkle: { value: twinkle },
    },
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    blending: THREE.AdditiveBlending,
    premultipliedAlpha: true,
    transparent: true,
    depthWrite: false,
  });
}

const VERTEX = `
uniform float halfHeight;
uniform float time;
uniform float twinkle;
varying float vLight;
void main() {
  vec4 seen = modelViewMatrix * vec4( position, 1.0 );
  seen.xyz *= 1.0 - ${LIFT.toFixed(3)} / length( seen.xyz );
  gl_Position = projectionMatrix * seen;
  gl_PointSize = ${GLOW.toFixed(3)} * projectionMatrix[ 1 ][ 1 ] * halfHeight / gl_Position.w;
  vec2 random = fract( sin( vec2( dot( position, vec3( 12.9898, 78.233, 37.719 ) ), dot( position, vec3( 39.346, 11.135, 83.155 ) ) ) ) * 43758.5453 );
  vLight = 1.0 - twinkle * ( 0.5 + 0.5 * sin( time * ( 0.6 + 1.4 * random.x ) + random.y * 6.2832 ) );
}`;

const FRAGMENT = `
uniform vec3 color;
varying float vLight;
void main() {
  float away = 2.0 * length( gl_PointCoord - 0.5 );
  float edge = fwidth( away );
  float bulb = 1.0 - smoothstep( ${(BULB / GLOW).toFixed(3)} - edge, ${(BULB / GLOW).toFixed(3)} + edge, away );
  float glow = pow( max( 1.0 - away, 0.0 ), 4.0 );
  gl_FragColor = vec4( color * vLight * ( bulb * ${BULB_LIGHT.toFixed(2)} + glow * ${GLOW_LIGHT.toFixed(2)} ), 0.0 );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
