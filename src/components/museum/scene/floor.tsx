"use client";

import { MeshReflectorMaterial } from "@react-three/drei";
import { type ThreeEvent, useThree } from "@react-three/fiber";
import { memo, useEffect, useMemo } from "react";
import { rayBoxes } from "@/lib/museum/space";
import { BOUNDS, CAMERA_WALLS } from "../floor-plan";
import { TAP_SLOP, useMuseum } from "../museum-context";
import { floorTexture } from "./floor-texture";

const WIDTH = BOUNDS.maxX - BOUNDS.minX;
const DEPTH = BOUNDS.maxZ - BOUNDS.minZ;
const CENTRE_X = (BOUNDS.minX + BOUNDS.maxX) / 2;
const CENTRE_Z = (BOUNDS.minZ + BOUNDS.maxZ) / 2;
const MAX_ANISOTROPY = 8;
const ROUGHNESS = 0.22;
// Module constants: the reflector rebuilds its render targets whenever `blur` is a new array.
const REFLECTOR_BLUR: [number, number] = [300, 100];
const REFLECTOR = {
  resolution: 1024,
  mixBlur: 1,
  mixStrength: 0.65,
  mirror: 0.45,
  roughness: 0.3,
  depthScale: 0,
  metalness: 0,
} as const;

/**
 * One polished floor under the whole museum, mirror-like when `reflections` is on.
 * Tapping it walks there, or to the foot of a wall in the way.
 */
export const Floor = memo(function Floor({ reflections }: { reflections: boolean }) {
  const museum = useMuseum();
  const maxAnisotropy = useThree((state) => state.gl.capabilities.getMaxAnisotropy());
  const map = useMemo(() => floorTexture(Math.min(MAX_ANISOTROPY, maxAnisotropy)), [maxAnisotropy]);

  useEffect(() => () => map.dispose(), [map]);

  function handleClick(event: ThreeEvent<MouseEvent>) {
    if (event.delta > TAP_SLOP) return;
    event.stopPropagation();
    // Walls have no handlers, so the tap can land on floor that a wall hides: stop at the wall.
    const { origin, direction } = event.ray;
    const reach = rayBoxes(origin, direction, CAMERA_WALLS, event.distance);
    museum.walkTo(origin.x + direction.x * reach, origin.z + direction.z * reach);
  }

  return (
    <mesh position={[CENTRE_X, 0, CENTRE_Z]} rotation={[-Math.PI / 2, 0, 0]} onClick={handleClick}>
      <planeGeometry args={[WIDTH, DEPTH]} />
      {reflections ? (
        <MeshReflectorMaterial map={map} blur={REFLECTOR_BLUR} {...REFLECTOR} />
      ) : (
        <meshStandardMaterial map={map} roughness={ROUGHNESS} metalness={0} />
      )}
    </mesh>
  );
});
