"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { useEffect } from "react";
import { useWorld } from "../render/world";

/** Half the drawing buffer: the floors blur the reflection anyway. */
const RESOLUTION = 0.5;

/** Renders the floor mirror each frame, after the camera has moved. Mount it after the camera rig. */
export function MirrorPass({ enabled }: { enabled: boolean }) {
  const { mirror } = useWorld();
  const { size, viewport } = useThree();

  useEffect(() => {
    mirror.enabled = enabled;
    mirror.setSize(enabled ? size.width * viewport.dpr * RESOLUTION : 1, enabled ? size.height * viewport.dpr * RESOLUTION : 1);
  }, [mirror, enabled, size, viewport.dpr]);

  useFrame(({ gl, scene, camera }) => mirror.render(gl, scene, camera));

  return null;
}
