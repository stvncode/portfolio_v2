"use client";

import { Environment, Lightformer } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { type RoomId, toWorld } from "@/lib/museum/space";
import { ROOMS } from "../floor-plan";
import { type Mood, MOODS } from "../materials";
import { useMuseum } from "../museum-context";

/** Mood values the renderer works with, made once. */
interface Light {
  sky: THREE.Color;
  ground: THREE.Color;
  ambient: number;
  sun: THREE.Color;
  sunIntensity: number;
  reflections: number;
  fog: THREE.Color;
  fogNear: number;
  fogFar: number;
}

/**
 * Which way the daylight falls: metres sideways per metre down. High and from
 * the north-west, so the shafts lean toward the doors and the light pools land in view.
 */
export const DAYLIGHT_SLANT = { x: 0.3, z: 0.2 };

const LIGHTS = Object.fromEntries(
  Object.entries(MOODS).map(([id, mood]) => [id, toLight(mood)]),
) as Record<RoomId, Light>;
const SUN_DISTANCE = 30;
const SUN_POSITION: [number, number, number] = [
  -DAYLIGHT_SLANT.x * SUN_DISTANCE,
  SUN_DISTANCE,
  -DAYLIGHT_SLANT.z * SUN_DISTANCE,
];
/** How quickly the light settles into a room's mood as you walk in. */
const EASE = 1.6;
const MAX_FRAME = 0.1;

/** A dim warm room for the reflections, with bright panels where the skylights, walls and sunlit floor would be. */
const STUDIO = {
  backdrop: "#2b251f",
  resolution: 256,
};

/** Always-on lights in the closed wings, mounted now so adding their pieces later recompiles nothing. */
const MONA_LISA = {
  from: { ...toWorld(ROOMS["2.11"], 19.5, 0), y: 6.4 },
  to: { ...toWorld(ROOMS["2.11"], 23.7, 0), y: 2 },
};
const ON_AIR = { ...toWorld(ROOMS["2.10"], 12, 0), y: 2.6 };
const FIREPLACE = { ...toWorld(ROOMS["2.11"], 13, -5.9), y: 0.7 };

/** Daylight from above, a soft studio for reflections, fog and background, eased toward the room you're in. */
export function Lighting() {
  const museum = useMuseum();
  const scene = useThree((state) => state.scene);
  const hemi = useRef<THREE.HemisphereLight>(null);
  const sun = useRef<THREE.DirectionalLight>(null);
  const [first] = useState(() => LIGHTS[museum.roomNow.current]);
  const fog = useMemo(() => new THREE.Fog(first.fog.clone(), first.fogNear, first.fogFar), [first]);
  const background = useMemo(() => first.fog.clone(), [first]);
  const spotTarget = useMemo(() => new THREE.Object3D(), []);

  useEffect(() => {
    scene.fog = fog;
    scene.background = background;
    return () => {
      scene.fog = null;
      scene.background = null;
    };
  }, [scene, fog, background]);

  useFrame((_, delta) => {
    const goal = LIGHTS[museum.roomNow.current];
    const step = 1 - Math.exp(-EASE * Math.min(delta, MAX_FRAME));
    if (hemi.current) {
      hemi.current.color.lerp(goal.sky, step);
      hemi.current.groundColor.lerp(goal.ground, step);
      hemi.current.intensity += (goal.ambient - hemi.current.intensity) * step;
    }
    if (sun.current) {
      sun.current.color.lerp(goal.sun, step);
      sun.current.intensity += (goal.sunIntensity - sun.current.intensity) * step;
    }
    fog.color.lerp(goal.fog, step);
    fog.near += (goal.fogNear - fog.near) * step;
    fog.far += (goal.fogFar - fog.far) * step;
    background.copy(fog.color);
    scene.environmentIntensity += (goal.reflections - scene.environmentIntensity) * step;
  });

  return (
    <>
      <hemisphereLight ref={hemi} args={[first.sky, first.ground, first.ambient]} />
      <directionalLight ref={sun} position={SUN_POSITION} color={first.sun} intensity={first.sunIntensity} />
      <Environment frames={1} resolution={STUDIO.resolution} environmentIntensity={first.reflections}>
        <color attach="background" args={[STUDIO.backdrop]} />
        <Lightformer form="rect" intensity={1.5} color="#fff6ea" scale={[12, 12, 1]} position={[0, 9, 0]} />
        <Lightformer form="rect" intensity={0.9} color="#ffe0b4" scale={[24, 1.6, 1]} position={[0, 3.5, -12]} />
        <Lightformer form="rect" intensity={0.9} color="#ffe0b4" scale={[24, 1.6, 1]} position={[0, 3.5, 12]} />
        <Lightformer form="rect" intensity={0.7} color="#d8e4ff" scale={[18, 2.4, 1]} position={[-12, 4, 0]} />
        <Lightformer form="rect" intensity={0.7} color="#d8e4ff" scale={[18, 2.4, 1]} position={[12, 4, 0]} />
        <Lightformer form="ring" intensity={1.2} color="#fff0d4" scale={5} position={[4, 7, 6]} />
        {/* Daylight bounced off the marble, so ceilings and undersides aren't left in the dark. */}
        <Lightformer form="rect" intensity={1} color="#f4e7d0" scale={[30, 30, 1]} position={[0, -5, 0]} />
      </Environment>
      <primitive object={spotTarget} position={[MONA_LISA.to.x, MONA_LISA.to.y, MONA_LISA.to.z]} />
      <spotLight
        position={[MONA_LISA.from.x, MONA_LISA.from.y, MONA_LISA.from.z]}
        target={spotTarget}
        color="#fff0d6"
        intensity={30}
        angle={0.42}
        penumbra={0.7}
        distance={14}
      />
      <pointLight position={[ON_AIR.x, ON_AIR.y, ON_AIR.z]} color="#ff3b30" intensity={4} distance={6} />
      <pointLight position={[FIREPLACE.x, FIREPLACE.y, FIREPLACE.z]} color="#ff9046" intensity={5} distance={7} />
    </>
  );
}

/** A mood's light, as colours the renderer can lerp. */
function toLight(mood: Mood): Light {
  return {
    sky: new THREE.Color(mood.sky),
    ground: new THREE.Color(mood.ground),
    ambient: mood.ambient,
    sun: new THREE.Color(mood.sun),
    sunIntensity: mood.sunIntensity,
    reflections: mood.reflections,
    fog: new THREE.Color(mood.fog),
    fogNear: mood.fogNear,
    fogFar: mood.fogFar,
  };
}
