import type { Point } from "@/lib/town/pathfinding";
import type { Move } from "./walker";

/** Someone standing or walking, as a circle on the floor. */
export interface Body extends Point {
  radius: number;
}

/** How far ahead, in metres, a walker watches for people in the way. */
const LOOK_AHEAD = 1.8;
/** The room left between two people who pass each other. */
const MARGIN = 0.15;
/** How sharply a walker turns out for someone right in front. */
const SWERVE = 1.6;
const STRAIGHT_AHEAD = 0.05;

/** A walker's next move, bent around the people just ahead of it. It keeps right of someone dead ahead. */
export function steer(walker: Body, move: Move, others: Body[]): Move {
  if (move.step === 0) return move;
  const right = { x: -move.z, z: move.x };
  let swerve = 0;
  for (const other of others) {
    const dx = other.x - walker.x;
    const dz = other.z - walker.z;
    const ahead = dx * move.x + dz * move.z;
    if (ahead <= 0 || ahead > LOOK_AHEAD) continue;
    const aside = dx * right.x + dz * right.z;
    const gap = walker.radius + other.radius + MARGIN;
    if (Math.abs(aside) >= gap) continue;
    const away = aside > STRAIGHT_AHEAD ? -1 : 1;
    swerve += away * (1 - ahead / LOOK_AHEAD) * (1 - Math.abs(aside) / gap / 2);
  }
  if (swerve === 0) return move;
  const x = move.x + right.x * swerve * SWERVE;
  const z = move.z + right.z * swerve * SWERVE;
  const length = Math.hypot(x, z);
  return { x: x / length, z: z / length, step: move.step };
}

/** How far to move a walker so it no longer overlaps anyone. */
export function push(walker: Body, others: Body[]): Point {
  const by = { x: 0, z: 0 };
  for (const other of others) {
    const dx = walker.x + by.x - other.x;
    const dz = walker.z + by.z - other.z;
    const distance = Math.hypot(dx, dz);
    const overlap = walker.radius + other.radius - distance;
    if (overlap <= 0) continue;
    // Exactly on top of each other: any way out will do.
    const out = distance > 0 ? { x: dx / distance, z: dz / distance } : { x: 1, z: 0 };
    by.x += out.x * overlap;
    by.z += out.z * overlap;
  }
  return by;
}
