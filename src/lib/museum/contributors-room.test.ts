import { describe, expect, it } from "vitest";
import contributors from "@/data/museum-contributors.json";
import { type Slot, slotPose, viewingSpots } from "@/lib/museum/space";
import { collides } from "@/lib/town/movement";
import { buildWalkGrid, findPath } from "@/lib/town/pathfinding";
import { BOUNDS, CAMERA_WALLS, EMPTY_FRAME, NAMES_WALL, OBSTACLES, PLAYER_RADIUS, PORTRAITS, ROOMS, SPAWN } from "./plan";

const ROOM = ROOMS.contributors;
const HUNG: [string, Slot][] = [
  ...PORTRAITS.map((slot, index): [string, Slot] => [`rank ${index + 1}`, slot]),
  ["names", NAMES_WALL],
  ["empty frame", EMPTY_FRAME],
];
// Just in front of and just behind a wall's face.
const NUDGE = 0.05;

describe("the contributors' room", () => {
  it("has a frame for everyone who gets one", () => {
    expect(PORTRAITS).toHaveLength(contributors.framed.length);
  });

  it("hangs everything flat on a wall, clear of the arch and of each other", () => {
    for (const [id, slot] of HUNG) {
      const pose = slotPose(ROOM, slot);
      const along = { x: -pose.normal.z, z: pose.normal.x };
      const [width, height] = slot.size;
      for (const offset of [-width / 2, 0, width / 2]) {
        const [x, z] = [pose.x + along.x * offset, pose.z + along.z * offset];
        const front = collides(x + pose.normal.x * NUDGE, z + pose.normal.z * NUDGE, 0, CAMERA_WALLS);
        // The arch is a gap in the wall, so a frame over it would have nothing behind it.
        const back = collides(x - pose.normal.x * NUDGE, z - pose.normal.z * NUDGE, 0, CAMERA_WALLS);
        expect({ id, offset, front, back }).toEqual({ id, offset, front: false, back: true });
      }
      expect(pose.y - height / 2, id).toBeGreaterThan(0);
      expect(pose.y + height / 2, id).toBeLessThan(ROOM.height);
      for (const [otherId, other] of HUNG) {
        if (other === slot || other.wall !== slot.wall) continue;
        const otherPose = slotPose(ROOM, other);
        const apart = Math.abs((pose.x - otherPose.x) * along.x + (pose.z - otherPose.z) * along.z);
        const clear = apart >= (width + other.size[0]) / 2 || Math.abs(pose.y - otherPose.y) >= (height + other.size[1]) / 2;
        expect(clear, `${id} / ${otherId}`).toBe(true);
      }
    }
  });

  it("lets you walk from the spawn to every viewing spot", () => {
    const grid = buildWalkGrid(BOUNDS, OBSTACLES, PLAYER_RADIUS + 0.1, 0.5);
    for (const [id, slot] of HUNG) {
      for (const spot of viewingSpots(ROOM, slot)) {
        expect(collides(spot.x, spot.z, PLAYER_RADIUS, OBSTACLES), id).toBe(false);
        expect(findPath(grid, SPAWN, spot).at(-1), id).toBe(spot);
      }
    }
  });
});
