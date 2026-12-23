"use client";

import type { ThreeEvent } from "@react-three/fiber";
import { type Sight, SIGHTS } from "@/lib/museum/interest";
import { CAMERA_WALLS } from "@/lib/museum/plan";
import { rayBoxes } from "@/lib/museum/space";
import { TAP_SLOP, useMuseum } from "../museum-context";
import { useCursor } from "../use-cursor";

/** How far wall art's tap target stands out from the wall, in metres. */
const DEPTH = 0.15;

/** An invisible box around everything you can look at up close: tapping it takes you there. */
export function SightTaps() {
  const museum = useMuseum();
  const point = useCursor();

  function handleClick(event: ThreeEvent<MouseEvent>, sight: Sight) {
    if (event.delta > TAP_SLOP) return;
    // Walls aren't tappable, so a tap can land on something behind one.
    const { origin, direction } = event.ray;
    if (rayBoxes(origin, direction, CAMERA_WALLS, event.distance) < event.distance - DEPTH) return;
    event.stopPropagation();
    museum.use(sight.interest);
  }

  return (
    <>
      {SIGHTS.map((sight) => (
        <mesh
          key={`${sight.interest.kind}:${sight.interest.id}`}
          visible={false}
          position={[sight.centre.x, sight.centre.y, sight.centre.z]}
          rotation-y={sight.front}
          onClick={(event) => handleClick(event, sight)}
          {...point}
        >
          <boxGeometry args={[sight.size.w, sight.size.h, sight.size.d || DEPTH]} />
        </mesh>
      ))}
    </>
  );
}
