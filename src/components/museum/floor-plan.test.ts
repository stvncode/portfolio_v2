import { describe, expect, it } from "vitest";
import { EXHIBITS } from "@/data/museum";
import { footprint, slotPose, viewingSpots } from "@/lib/museum/space";
import { collides } from "@/lib/town/movement";
import { buildWalkGrid, findPath } from "@/lib/town/pathfinding";
import {
  BOUNDS,
  CAMERA_WALLS,
  CLOSED_WINGS,
  OBSTACLES,
  OPEN_WINGS,
  PLAYER_RADIUS,
  ROOMS,
  SLOTS,
  SPAWN,
} from "./floor-plan";

const OPEN_EXHIBITS = EXHIBITS.filter((exhibit) => OPEN_WINGS.includes(exhibit.release));
const WALL_SLOTS = Object.entries(SLOTS).filter(([, slot]) => slot.wall !== "floor");
// Just in front of and just behind a wall's face.
const NUDGE = 0.05;

describe("floor plan", () => {
  it("gives every exhibit in an open wing a slot in that wing", () => {
    expect(OPEN_EXHIBITS.length).toBeGreaterThan(0);
    for (const exhibit of OPEN_EXHIBITS) expect(SLOTS[exhibit.id]?.room, exhibit.id).toBe(exhibit.release);
  });

  it("hangs wall art flat on a wall, clear of corners, doorways and other art", () => {
    const spans: { id: string; key: string; from: number; to: number }[] = [];
    for (const [id, slot] of WALL_SLOTS) {
      const room = ROOMS[slot.room];
      const pose = slotPose(room, slot);
      const along = { x: -pose.normal.z, z: pose.normal.x };
      const [width, height] = slot.size;
      for (const offset of [-width / 2, 0, width / 2]) {
        const x = pose.x + along.x * offset;
        const z = pose.z + along.z * offset;
        const front = collides(x + pose.normal.x * NUDGE, z + pose.normal.z * NUDGE, 0, CAMERA_WALLS);
        const back = collides(x - pose.normal.x * NUDGE, z - pose.normal.z * NUDGE, 0, CAMERA_WALLS);
        expect({ id, offset, front, back }).toEqual({ id, offset, front: false, back: true });
      }
      const top = slot.wall === "panel" ? (room.panel?.height ?? 0) : room.height;
      expect(pose.y - height / 2, id).toBeGreaterThan(0);
      expect(pose.y + height / 2, id).toBeLessThan(top);
      const centre = pose.x * along.x + pose.z * along.z;
      spans.push({ id, key: `${slot.room}/${slot.wall}`, from: centre - width / 2, to: centre + width / 2 });
    }
    for (const a of spans) {
      for (const b of spans) {
        if (a !== b && a.key === b.key) expect(a.to <= b.from || b.to <= a.from, `${a.id} / ${b.id}`).toBe(true);
      }
    }
  });

  it("keeps floor pieces clear of walls and panels", () => {
    for (const [id, slot] of Object.entries(SLOTS).filter(([, slot]) => slot.wall === "floor")) {
      const rect = footprint(ROOMS[slot.room], slot);
      const hit = CAMERA_WALLS.some(
        (wall) => Math.abs(rect.x - wall.x) < (rect.w + wall.w) / 2 && Math.abs(rect.z - wall.z) < (rect.d + wall.d) / 2,
      );
      expect(hit, id).toBe(false);
    }
  });

  it("lets you walk from the spawn to every viewing spot", () => {
    const grid = buildWalkGrid(BOUNDS, OBSTACLES, PLAYER_RADIUS + 0.1, 0.5);
    for (const [id, slot] of Object.entries(SLOTS)) {
      for (const spot of viewingSpots(ROOMS[slot.room], slot)) {
        expect(collides(spot.x, spot.z, PLAYER_RADIUS, OBSTACLES), id).toBe(false);
        expect(findPath(grid, SPAWN, spot).at(-1), id).toBe(spot);
      }
    }
  });

  it("ropes off the closed wings and leaves the open archways free", () => {
    for (const release of CLOSED_WINGS) {
      expect(collides(ROOMS[release].door.x, ROOMS[release].door.z, PLAYER_RADIUS, OBSTACLES), release).toBe(true);
    }
    for (const release of OPEN_WINGS) {
      expect(collides(ROOMS[release].door.x, ROOMS[release].door.z, PLAYER_RADIUS, OBSTACLES), release).toBe(false);
    }
  });
});
