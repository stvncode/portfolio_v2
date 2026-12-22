"use client";

import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { seededRandom } from "@/lib/town/scatter";

interface MotesProps {
  /** Centre of the box they drift in. */
  position: [number, number, number];
  /** Size of that box, in metres. */
  scale: [number, number, number];
  count: number;
  color: string;
  /** The same seed scatters them the same way on every visit. */
  seed: number;
}

/** Glow diameter of one mote, in metres, and the most pixels it may cover when it drifts past your nose. */
const SIZE = 0.07;
const MAX_PIXELS = 40;
const DRIFT = 0.25;
const SPEED = { min: 0.12, max: 0.32 };
const OPACITY = 0.55;
const DRAWING_BUFFER = new THREE.Vector2();

const VERTEX = /* glsl */ `
  uniform float time;
  uniform float halfHeight;
  attribute vec4 motion;
  varying float vAlpha;

  void main() {
    float t = time * motion.z;
    vec3 drift = vec3(sin(t + motion.x), cos(t * 0.8 + motion.y), cos(t * 0.6 + motion.x)) * ${DRIFT.toFixed(2)};
    vec4 view = modelViewMatrix * vec4(position + drift, 1.0);
    gl_Position = projectionMatrix * view;
    gl_PointSize = min(${SIZE.toFixed(2)} * projectionMatrix[1][1] * halfHeight / -view.z, ${MAX_PIXELS.toFixed(1)});
    vAlpha = ${OPACITY.toFixed(2)} * (0.6 + 0.4 * sin(time * 1.3 + motion.w));
  }
`;

// Unlike drei's Sparkles, the falloff stays finite and within 0..1: an infinite alpha turns into NaN in bloom's float buffers.
const FRAGMENT = /* glsl */ `
  uniform vec3 tint;
  varying float vAlpha;

  void main() {
    float glow = 1.0 - smoothstep(0.0, 0.5, length(gl_PointCoord - 0.5));
    gl_FragColor = vec4(tint, glow * glow * vAlpha);
    #include <colorspace_fragment>
  }
`;

/** Dust drifting and glinting in a box of daylight. */
export function Motes({ position, scale: [w, h, d], count, color, seed }: MotesProps) {
  const geometry = useMemo(() => motesGeometry([w, h, d], count, seed), [w, h, d, count, seed]);
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: { time: { value: 0 }, halfHeight: { value: 1 }, tint: { value: new THREE.Color(color) } },
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    [color],
  );

  useEffect(() => () => geometry.dispose(), [geometry]);
  useEffect(() => () => material.dispose(), [material]);

  useFrame(({ clock, gl }) => {
    material.uniforms.time.value = clock.elapsedTime;
    material.uniforms.halfHeight.value = gl.getDrawingBufferSize(DRAWING_BUFFER).y / 2;
  });

  return <points position={position} geometry={geometry} material={material} />;
}

/** Seeded points in the box, each with its own drift phases and speed. */
function motesGeometry([w, h, d]: [number, number, number], count: number, seed: number): THREE.BufferGeometry {
  const random = seededRandom(seed);
  const positions = new Float32Array(count * 3);
  const motion = new Float32Array(count * 4);
  for (let index = 0; index < count; index += 1) {
    positions.set([(random() - 0.5) * w, (random() - 0.5) * h, (random() - 0.5) * d], index * 3);
    const speed = SPEED.min + random() * (SPEED.max - SPEED.min);
    motion.set([random() * Math.PI * 2, random() * Math.PI * 2, speed, random() * Math.PI * 2], index * 4);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("motion", new THREE.BufferAttribute(motion, 4));
  return geometry;
}
