"use client";

import { useFrame } from "@react-three/fiber";
import { Suspense, useMemo, useRef } from "react";
import * as THREE from "three";
import { useMuseum } from "../museum-context";
import { Prepared } from "../render/prepared";
import { Character } from "./character";

const MAX_FRAME = 0.05;
const projection = new THREE.Matrix4();

interface CrowdProps {
  /** How many visitors, besides the people who work here. */
  visitors: number;
  small: boolean;
  softHair: boolean;
  /** Post-processing is on. */
  post: boolean;
}

/** Everyone in the museum but you, each loading on their own and showing once they can draw without a hitch. */
export function Crowd({ visitors, small, softHair, post }: CrowdProps) {
  const { crowd, player } = useMuseum();
  const view = useRef(new THREE.Frustum());
  const actors = useMemo(() => {
    const [staff, guests] = [false, true].map((visits) => crowd.actors.filter(({ member }) => (member.role === "visitor") === visits));
    return [...staff, ...guests.slice(0, visitors)];
  }, [crowd, visitors]);

  useFrame(({ camera }, delta) => {
    crowd.step(Math.min(delta, MAX_FRAME), player.current);
    view.current.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  });

  return (
    <>
      {actors.map((actor) => (
        <Suspense key={actor.id} fallback={null}>
          <Prepared post={post}>
            <Character actor={actor} view={view} small={small} softHair={softHair} />
          </Prepared>
        </Suspense>
      ))}
    </>
  );
}
