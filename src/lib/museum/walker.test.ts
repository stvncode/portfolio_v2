import { describe, expect, it } from "vitest";
import type { Rect } from "@/lib/town/movement";
import { followPath, stepWalker } from "./walker";

const BOUNDS = { minX: -10, maxX: 10, minZ: -10, maxZ: 10 };
// A wall along z, just east of the walker.
const WALL: Rect[] = [{ x: 1, z: 0, w: 0.2, d: 10 }];
const RADIUS = 0.4;

describe("followPath", () => {
  it("drops reached waypoints and steps toward the next, never past it", () => {
    const path = [
      { x: 0.1, z: 0 },
      { x: 3, z: 0 },
    ];
    expect(followPath({ x: 0, z: 0 }, path, 1)).toEqual({ x: 1, z: 0, step: 1 });
    expect(path).toEqual([{ x: 3, z: 0 }]);
    expect(followPath({ x: 0, z: 0 }, path, 5).step).toBe(3);
  });

  it("empties the path and stops on arrival", () => {
    const path = [{ x: 3.05, z: 0 }];
    expect(followPath({ x: 3, z: 0 }, path, 1).step).toBe(0);
    expect(path).toEqual([]);
  });
});

describe("stepWalker", () => {
  it("slides along a wall it walks into at an angle, turning toward the move", () => {
    const walker = { x: 0.5, z: 0, heading: 0 };
    const motion = { phase: 0, speed: 0 };
    const move = { x: Math.SQRT1_2, z: Math.SQRT1_2, step: 0.5 };
    const result = stepWalker(walker, motion, move, RADIUS, WALL, BOUNDS, 0.1);
    expect(result).toMatchObject({ moving: true, blocked: false });
    expect(walker.x).toBe(0.5);
    expect(walker.z).toBeCloseTo(0.5 * Math.SQRT1_2);
    expect(walker.heading).toBeCloseTo(Math.PI / 4);
    expect(motion.phase).toBeGreaterThan(0);
  });

  it("reports blocked when walking straight into a wall", () => {
    const walker = { x: 0.5, z: 0, heading: 0 };
    const motion = { phase: 0, speed: 0 };
    const result = stepWalker(walker, motion, { x: 1, z: 0, step: 0.5 }, RADIUS, WALL, BOUNDS, 0.016);
    expect(result).toEqual({ moving: true, travelled: 0, blocked: true });
    expect(walker).toMatchObject({ x: 0.5, z: 0 });
    expect(motion.phase).toBe(0);
  });
});
