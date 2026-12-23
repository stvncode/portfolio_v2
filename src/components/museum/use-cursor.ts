"use client";

import { useThree } from "@react-three/fiber";
import { useEffect, useMemo } from "react";

/** Handlers that show a pointing hand over something you can tap in the 3D view. Spread them on its mesh. */
export function useCursor() {
  const element = useThree((state) => state.gl.domElement);
  useEffect(
    () => () => {
      element.style.cursor = "";
    },
    [element],
  );
  return useMemo(
    () => ({
      onPointerOver: () => {
        element.style.cursor = "pointer";
      },
      onPointerOut: () => {
        element.style.cursor = "";
      },
    }),
    [element],
  );
}
