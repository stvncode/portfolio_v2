import type { Point } from "@/lib/town/pathfinding";
import type { Sightline } from "../museum-context";

/** Half the width kept clear around the line from the camera to what it looks at, in metres. */
const CORRIDOR = 1.1;

/** Whether someone standing at `at` blocks the camera's view of what it looks at up close. */
export function inTheWay(line: Sightline | null, at: Point): boolean {
  if (!line) return false;
  const dx = line.to.x - line.from.x;
  const dz = line.to.z - line.from.z;
  const length = Math.hypot(dx, dz) || 1;
  const along = ((at.x - line.from.x) * dx + (at.z - line.from.z) * dz) / length;
  const aside = Math.abs((at.x - line.from.x) * dz - (at.z - line.from.z) * dx) / length;
  // The view widens toward what it shows, so people beside it are in the picture too.
  return along > -CORRIDOR && along < length && aside < CORRIDOR + Math.max(0, along) / 2;
}
