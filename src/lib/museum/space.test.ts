import { describe, expect, it } from "vitest";
import { angleDelta } from "@/lib/town/movement";
import {
  moveDirection,
  rayBoxes,
  type Room,
  roomAt,
  type RoomId,
  slotPose,
  softDistance,
  type Solid,
  toWorld,
} from "./space";

const HALL: Room = { id: "hall", door: { x: 0, z: 11 }, axis: { x: 0, z: -1 }, width: 30, depth: 22, height: 11 };
// Runs west from the hall's west wall, like the 2.8 wing.
const WING: Room = { id: "2.8", door: { x: -15, z: 0 }, axis: { x: -1, z: 0 }, width: 14, depth: 24, height: 7 };
const ROOMS = { hall: HALL, "2.8": WING } as Record<RoomId, Room>;

describe("toWorld and slotPose", () => {
  it("measures u along the axis and v to the right of someone walking in", () => {
    expect(toWorld(WING, 5, 2)).toEqual({ x: -20, z: -2 });
  });

  it("hangs wall art on the inner face, facing into the room", () => {
    const left = slotPose(WING, { room: "2.8", wall: "left", u: 10, size: [2, 1], hang: 2 });
    expect(left).toMatchObject({ x: -25, y: 2, z: 6.7 });
    expect(angleDelta(left.rotationY, Math.PI)).toBeCloseTo(0);

    const end = slotPose(WING, { room: "2.8", wall: "end", v: 3, size: [2, 1] });
    expect(end).toMatchObject({ x: -38.7, z: -3 });
    expect(angleDelta(end.rotationY, Math.PI / 2)).toBeCloseTo(0);
  });
});

describe("rayBoxes", () => {
  const near: Solid = { x: 5, z: 0, w: 2, d: 2, height: 3 };
  const far: Solid = { x: 10, z: 0, w: 2, d: 2, height: 3 };
  const origin = { x: 0, y: 1, z: 0 };
  const east = { x: 1, y: 0, z: 0 };

  it("returns the distance to the nearest solid the ray enters", () => {
    expect(rayBoxes(origin, east, [far, near])).toBeCloseTo(4);
    expect(rayBoxes({ x: 5, y: 1, z: 0 }, east, [near])).toBe(0);
  });

  it("returns far when nothing is hit before it", () => {
    expect(rayBoxes(origin, east, [near], 3.5)).toBe(3.5);
    expect(rayBoxes({ x: 0, y: 4, z: 0 }, east, [near])).toBe(Infinity);
    expect(rayBoxes(origin, { x: -1, y: 0, z: 0 }, [near])).toBe(Infinity);
  });
});

describe("roomAt", () => {
  it("finds the room you are in", () => {
    expect(roomAt(ROOMS, 0, 0, "2.8")).toBe("hall");
    expect(roomAt(ROOMS, -20, 0, "hall")).toBe("2.8");
  });

  it("keeps the last room while you are in a doorway", () => {
    expect(roomAt(ROOMS, -15.2, 0, "hall")).toBe("hall");
    expect(roomAt(ROOMS, -14.8, 0, "2.8")).toBe("2.8");
  });
});

describe("moveDirection", () => {
  it("walks away from the camera on forward and to its right on right", () => {
    const forward = moveDirection(Math.PI, 1, 0);
    expect(forward.x).toBeCloseTo(0);
    expect(forward.z).toBeCloseTo(-1);
    const right = moveDirection(Math.PI, 0, 1);
    expect(right.x).toBeCloseTo(1);
    expect(right.z).toBeCloseTo(0);
  });

  it("gives a unit vector for diagonals and none without input", () => {
    const diagonal = moveDirection(0.3, 1, -1);
    expect(Math.hypot(diagonal.x, diagonal.z)).toBeCloseTo(1);
    expect(moveDirection(0.3, 0, 0)).toEqual({ x: 0, z: 0 });
  });
});

describe("softDistance", () => {
  it("is where the picture and the view have as many pixels per metre", () => {
    // From 2 metres, a 90 degree lens sees 4 metres of wall: 1000 pixels high, that is 250 a metre.
    expect(softDistance(250, 1000, 90)).toBeCloseTo(2);
  });
});
