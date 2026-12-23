"use client";

import type { ThreeEvent } from "@react-three/fiber";
import { BOUNDS, CAMERA_WALLS } from "@/lib/museum/plan";
import { rayBoxes } from "@/lib/museum/space";
import { TAP_SLOP, useMuseum } from "../museum-context";

const WIDTH = BOUNDS.maxX - BOUNDS.minX;
const DEPTH = BOUNDS.maxZ - BOUNDS.minZ;
const CENTRE_X = (BOUNDS.minX + BOUNDS.maxX) / 2;
const CENTRE_Z = (BOUNDS.minZ + BOUNDS.maxZ) / 2;

/** An invisible plane over every floor: tapping it walks there, or to the foot of a wall in the way. */
export function FloorTaps() {
  const museum = useMuseum();

  function handleClick(event: ThreeEvent<MouseEvent>) {
    if (event.delta > TAP_SLOP) return;
    event.stopPropagation();
    // Walls aren't tappable, so the tap can land on floor that a wall hides: stop at the wall.
    const { origin, direction } = event.ray;
    const reach = rayBoxes(origin, direction, CAMERA_WALLS, event.distance);
    museum.walkTo(origin.x + direction.x * reach, origin.z + direction.z * reach);
  }

  return (
    <mesh visible={false} position={[CENTRE_X, 0, CENTRE_Z]} rotation={[-Math.PI / 2, 0, 0]} onClick={handleClick}>
      <planeGeometry args={[WIDTH, DEPTH]} />
    </mesh>
  );
}
