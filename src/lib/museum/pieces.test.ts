import { describe, expect, it } from "vitest";
import { slotPose } from "@/lib/museum/space";
import { CAMERA_WALLS, PIECES, ROOMS, SLOTS, standOf, WALL_PLINTH } from "./plan";

describe("3D pieces", () => {
  it("stand on stone clear of every wall, a wall sculpture's plinth just in front of its wall", () => {
    expect(PIECES.length).toBeGreaterThan(0);
    for (const id of PIECES) {
      const stand = standOf(id);
      const hit = CAMERA_WALLS.some(
        (wall) => Math.abs(stand.x - wall.x) < (stand.w + wall.w) / 2 && Math.abs(stand.z - wall.z) < (stand.d + wall.d) / 2,
      );
      expect(hit, id).toBe(false);
      const slot = SLOTS[id];
      if (slot.wall === "floor") continue;
      const { x, z, normal } = slotPose(ROOMS[slot.room], slot);
      const depth = Math.abs(normal.x) * stand.w + Math.abs(normal.z) * stand.d;
      const length = Math.abs(normal.z) * stand.w + Math.abs(normal.x) * stand.d;
      const out = (stand.x - x) * normal.x + (stand.z - z) * normal.z;
      expect([length, depth], id).toEqual(slot.size);
      expect(out - depth / 2, id).toBeCloseTo(WALL_PLINTH.gap);
    }
  });
});
