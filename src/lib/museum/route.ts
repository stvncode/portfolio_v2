import { buildWalkGrid, findPath, type Point, type WalkGrid } from "@/lib/town/pathfinding";
import { BOUNDS, OBSTACLES, PLAYER_RADIUS } from "./plan";

/** Path grid resolution, in metres. */
const CELL = 0.5;
/** A little extra room so paths don't scrape walls. */
const CLEARANCE = 0.1;
let grid: WalkGrid | null = null;

/** The way from `from` to `to`, or the free spot nearest to it, around everything that stands still. Empty when there is none. */
export function route(from: Point, to: Point): Point[] {
  grid ??= buildWalkGrid(BOUNDS, OBSTACLES, PLAYER_RADIUS + CLEARANCE, CELL);
  return findPath(grid, from, to);
}
