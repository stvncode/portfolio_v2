import type { FigureMotion } from "@/components/town/kit/figure";
import { angleDelta, type Bounds, type Rect, slide } from "@/lib/town/movement";
import type { Point } from "@/lib/town/pathfinding";

/** Anyone who walks: the player, a visitor, the guide. Heading 0 faces +z. */
export interface Walker {
  x: number;
  z: number;
  heading: number;
}

/** One frame's intent: a unit direction and how far to go. */
export interface Move {
  x: number;
  z: number;
  step: number;
}

export interface WalkResult {
  moving: boolean;
  /** Distance actually covered after sliding along obstacles. */
  travelled: number;
  /** Wanted to move but couldn't. */
  blocked: boolean;
}

/** Close enough to a waypoint to count as there. */
export const ARRIVE_DISTANCE = 0.15;
const TURN_RATE = 12;
const STRIDE = 2.4;
const SPEED_EASE = 10;
const STUCK = 0.0001;

/**
 * The next step along `path`, at most `maxStep` long. Drops the waypoints
 * already reached, so `path` is empty once the walker has arrived.
 */
export function followPath(walker: Point, path: Point[], maxStep: number): Move {
  while (path.length > 0) {
    const dx = path[0].x - walker.x;
    const dz = path[0].z - walker.z;
    const distance = Math.hypot(dx, dz);
    if (distance >= ARRIVE_DISTANCE) {
      return { x: dx / distance, z: dz / distance, step: Math.min(distance, maxStep) };
    }
    path.shift();
  }
  return { x: 0, z: 0, step: 0 };
}

/**
 * Moves the walker one frame: slides along obstacles, turns toward the way it
 * travels, and advances the Figure's stride.
 */
export function stepWalker(
  walker: Walker,
  motion: FigureMotion,
  move: Move,
  radius: number,
  obstacles: Rect[],
  bounds: Bounds,
  delta: number,
): WalkResult {
  const moving = move.step > 0 && (move.x !== 0 || move.z !== 0);
  let travelled = 0;
  if (moving) {
    const next = slide(walker.x, walker.z, move.x * move.step, move.z * move.step, radius, obstacles, bounds);
    travelled = Math.hypot(next.x - walker.x, next.z - walker.z);
    walker.x = next.x;
    walker.z = next.z;
    walker.heading += angleDelta(walker.heading, Math.atan2(move.x, move.z)) * Math.min(1, TURN_RATE * delta);
    motion.phase += (travelled / STRIDE) * Math.PI * 2;
  }
  motion.speed += ((moving ? 1 : 0) - motion.speed) * Math.min(1, SPEED_EASE * delta);
  return { moving, travelled, blocked: moving && travelled < STUCK };
}
