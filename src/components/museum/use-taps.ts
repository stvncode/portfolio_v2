"use client";

import { type ThreeEvent, useThree } from "@react-three/fiber";
import { useCallback, useEffect } from "react";
import { CAMERA_WALLS } from "@/lib/museum/plan";
import { rayBoxes } from "@/lib/museum/space";
import { TAP_SLOP } from "./museum-context";

/**
 * Gives handlers for a mesh in the 3D view that calls `onTap` when you tap it, and that shows a pointing hand under the
 * mouse. Neither works through a wall, or while `isThere` is false. `depth` is how far the mesh reaches into a wall, in metres.
 */
export function useTaps(depth = 0) {
  const element = useThree((state) => state.gl.domElement);
  useEffect(
    () => () => {
      element.style.cursor = "";
    },
    [element],
  );
  return useCallback(
    (onTap: () => void, isThere: () => boolean = () => true) => ({
      onClick(event: ThreeEvent<MouseEvent>) {
        if (event.delta > TAP_SLOP || !isThere() || isHidden(event, depth)) return;
        event.stopPropagation();
        onTap();
      },
      onPointerMove(event: ThreeEvent<PointerEvent>) {
        const tappable = isThere() && !isHidden(event, depth);
        // Takes the hand away for whatever is behind this, so it comes first.
        if (tappable) event.stopPropagation();
        element.style.cursor = tappable ? "pointer" : "";
      },
      onPointerOut() {
        element.style.cursor = "";
      },
    }),
    [element, depth],
  );
}

/** Whether a wall is in front of what the pointer is on. Walls themselves aren't tappable. */
function isHidden({ ray, distance }: ThreeEvent<MouseEvent>, depth: number): boolean {
  return rayBoxes(ray.origin, ray.direction, CAMERA_WALLS, distance) < distance - depth;
}
