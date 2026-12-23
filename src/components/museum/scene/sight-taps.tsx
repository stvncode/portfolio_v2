"use client";

import { SIGHTS } from "@/lib/museum/interest";
import { useMuseum } from "../museum-context";
import { useTaps } from "../use-taps";

/** How deep wall art's tap target is, in metres: half of it is inside the wall. */
const DEPTH = 0.15;

/** An invisible box around everything you can look at up close: tapping it takes you there. */
export function SightTaps() {
  const museum = useMuseum();
  const taps = useTaps(DEPTH);
  return (
    <>
      {SIGHTS.map((sight) => (
        <mesh
          key={`${sight.interest.kind}:${sight.interest.id}`}
          visible={false}
          position={[sight.centre.x, sight.centre.y, sight.centre.z]}
          rotation-y={sight.front}
          {...taps(() => museum.use(sight.interest))}
        >
          <boxGeometry args={[sight.size.w, sight.size.h, sight.size.d || DEPTH]} />
        </mesh>
      ))}
    </>
  );
}
