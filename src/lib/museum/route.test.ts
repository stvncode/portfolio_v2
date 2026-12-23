import { expect, it } from "vitest";
import type { Point } from "@/lib/town/pathfinding";
import { BODY_RADIUS } from "./crowd";
import { ROOMS, SPAWN } from "./plan";
import { route } from "./route";

it("goes around someone who stands in the way", () => {
  const direct = [SPAWN, ...route(SPAWN, ROOMS["2.8"].door)];
  const someone = { ...between(direct[0], direct[1], 0.5), radius: BODY_RADIUS };
  const around = [SPAWN, ...route(SPAWN, ROOMS["2.8"].door, [someone])];
  expect(nearest(direct, someone)).toBeLessThan(BODY_RADIUS);
  expect(nearest(around, someone)).toBeGreaterThan(BODY_RADIUS * 2);
  expect(around.at(-1)).toEqual(direct.at(-1));
});

/** How near a path comes to `point`. */
function nearest(path: Point[], point: Point): number {
  const steps = path.slice(1).flatMap((end, leg) => Array.from({ length: 101 }, (_, step) => between(path[leg], end, step / 100)));
  return Math.min(...steps.map(({ x, z }) => Math.hypot(x - point.x, z - point.z)));
}

function between(a: Point, b: Point, share: number): Point {
  return { x: a.x + (b.x - a.x) * share, z: a.z + (b.z - a.z) * share };
}
