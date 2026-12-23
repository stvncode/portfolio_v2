"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { createContext, type ReactNode, useContext, useEffect, useState } from "react";
import { Lighting } from "./lighting";
import { Mirror } from "./mirror";

/** The light the scene shares: room probes, the people's irradiance grid and the floor mirror. */
export interface World {
  lighting: Lighting;
  mirror: Mirror;
}

const WorldContext = createContext<World | null>(null);

/** Holds the World for the scene inside it, and recaptures the probes whenever something asks. */
export function WorldProvider({ children }: { children: ReactNode }) {
  const gl = useThree((state) => state.gl);
  const [world, setWorld] = useState<World | null>(null);

  useEffect(() => {
    const mirror = new Mirror();
    const created = { mirror, lighting: new Lighting(gl, mirror.uniforms.mirrorOn) };
    setWorld(created);
    return () => {
      created.lighting.dispose();
      mirror.dispose();
    };
  }, [gl]);

  useFrame(({ scene }) => world?.lighting.update(scene));

  if (!world) return null;
  return <WorldContext.Provider value={world}>{children}</WorldContext.Provider>;
}

export function useWorld(): World {
  const world = useContext(WorldContext);
  if (!world) throw new Error("useWorld must be used inside the WorldProvider");
  return world;
}
