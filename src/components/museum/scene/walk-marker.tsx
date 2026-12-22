"use client";

import { useFrame } from "@react-three/fiber";
import { useRef } from "react";
import type * as THREE from "three";
import { useMuseum } from "../museum-context";

const GOLD = "#c9a227";
const RIPPLE_MS = 650;
const LIFT = 0.03;

/** A gold ring that ripples out where your walk ends, and a dot that stays until you get there. */
export function WalkMarker() {
  const museum = useMuseum();
  const ring = useRef<THREE.Mesh>(null);
  const dot = useRef<THREE.Mesh>(null);

  useFrame(() => {
    const mark = museum.clickMark.current;
    const age = mark ? (performance.now() - mark.at) / RIPPLE_MS : 1;
    if (ring.current) {
      ring.current.visible = Boolean(mark) && age < 1;
      if (mark && age < 1) {
        ring.current.position.set(mark.x, LIFT, mark.z);
        ring.current.scale.setScalar(0.35 + age * 0.9);
        (ring.current.material as THREE.MeshBasicMaterial).opacity = 0.9 * (1 - age);
      }
    }
    if (dot.current) {
      dot.current.visible = Boolean(mark) && museum.target.current !== null;
      if (mark) dot.current.position.set(mark.x, LIFT, mark.z);
    }
  });

  return (
    <>
      <mesh ref={ring} rotation={[-Math.PI / 2, 0, 0]} visible={false} renderOrder={3}>
        <ringGeometry args={[0.78, 1, 32]} />
        <meshBasicMaterial color={GOLD} transparent opacity={0} depthWrite={false} />
      </mesh>
      <mesh ref={dot} rotation={[-Math.PI / 2, 0, 0]} visible={false} renderOrder={3}>
        <circleGeometry args={[0.16, 16]} />
        <meshBasicMaterial color={GOLD} transparent opacity={0.85} depthWrite={false} />
      </mesh>
    </>
  );
}
