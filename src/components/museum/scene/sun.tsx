"use client";

import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { SUN, TO_SUN } from "@/lib/museum/plan";
import { SUN_INTENSITY } from "../render/sun";

/** Half the side of the square the sun shadows cover, whose middle is this far ahead of the camera. */
const SHADOW_SPAN = 11;
const SHADOW_MAP = 1024;
/** How far back along the sun's ray the shadow camera stands. */
const SHADOW_DISTANCE = 40;
const TOWARD_SUN = new THREE.Vector3(TO_SUN.x, TO_SUN.y, TO_SUN.z);

/**
 * The sun as a directional light. Materials take it only where the skylights let it in (see patchMaterial): it lights
 * the people and props there, and with `shadows` the people's shadows fall in the baked sun patches.
 */
export function Sun({ shadows }: { shadows: boolean }) {
  const light = useMemo(() => {
    const sun = new THREE.DirectionalLight(new THREE.Color().setRGB(...SUN.color, THREE.LinearSRGBColorSpace), SUN_INTENSITY);
    sun.castShadow = shadows;
    sun.shadow.mapSize.set(SHADOW_MAP, SHADOW_MAP);
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.02;
    Object.assign(sun.shadow.camera, {
      left: -SHADOW_SPAN,
      right: SHADOW_SPAN,
      top: SHADOW_SPAN,
      bottom: -SHADOW_SPAN,
      near: 1,
      far: SHADOW_DISTANCE * 2,
    });
    return sun;
  }, [shadows]);
  const ahead = useMemo(() => new THREE.Vector3(), []);

  useEffect(() => () => light.dispose(), [light]);

  useFrame(({ camera }) => {
    camera.getWorldDirection(ahead).setY(0).normalize().multiplyScalar(SHADOW_SPAN).add(camera.position).setY(0);
    light.target.position.copy(ahead);
    light.target.updateMatrixWorld();
    light.position.copy(ahead).addScaledVector(TOWARD_SUN, SHADOW_DISTANCE);
  });

  return (
    <>
      <primitive object={light} />
      <primitive object={light.target} />
    </>
  );
}
