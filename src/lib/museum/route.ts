import { buildWalkGrid, findPath, type Point, type WalkGrid } from "@/lib/town/pathfinding";
import { BOUNDS, OBSTACLES, PLAYER_RADIUS } from "./plan";
import type { Body } from "./steer";

/** Path grid resolution, in metres. */
const CELL = 0.5;
/** A little extra room so paths don't scrape walls. */
const CLEARANCE = 0.1;
let grid: WalkGrid | null = null;

/**
 * The way from `from` to `to`, or the free spot nearest to it, around everything that stands still and around where
 * `people` are now. Empty when there is none.
 */
export function route(from: Point, to: Point, people: Body[] = []): Point[] {
  grid ??= buildWalkGrid(BOUNDS, OBSTACLES, PLAYER_RADIUS + CLEARANCE, CELL);
  return findPath(people.length > 0 ? occupied(grid, people) : grid, from, to);
}

/** The grid with the cells people are in the way of blocked too. */
function occupied(grid: WalkGrid, people: Body[]): WalkGrid {
  const blocked = grid.blocked.map((wall, index) => {
    const x = grid.bounds.minX + (index % grid.columns) * grid.cell;
    const z = grid.bounds.minZ + Math.floor(index / grid.columns) * grid.cell;
    return wall || people.some((one) => Math.hypot(one.x - x, one.z - z) < one.radius + PLAYER_RADIUS + CLEARANCE) ? 1 : 0;
  });
  return { ...grid, blocked };
}
