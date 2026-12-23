import { describe, expect, it } from "vitest";
import { audiblePiece, isNearRoom, MUSIC, type MusicPiece, musicLevel, murmurLevel, nextVariant, panOf, stepLevel, surfaceAt } from "./acoustics";
import { SPAWN } from "./plan";

const piece = (id: string) => MUSIC.find((candidate) => candidate.id === id) as MusicPiece;
/** A floor point `distance` metres from a stand's edge along x, towards positive x for 1 and away for -1. */
const beside = ({ stand }: MusicPiece, distance: number, side: 1 | -1) => ({ x: stand.x + side * (stand.w / 2 + distance), z: stand.z });

const facing = (at: { x: number; z: number }, { stand }: MusicPiece) => Math.atan2(stand.x - at.x, stand.z - at.z);
const EAST = Math.PI / 2;

const lights = piece("sendspin-visualizer-hue-sync");
const fades = piece("smart-fades-beat-matching");
const shuffle = piece("smart-shuffle");
const radio = piece("ai-radio-dj");

describe("surfaceAt", () => {
  it("is stone in the hall and wood in the wings, and in a doorway goes by the room you were in", () => {
    expect(surfaceAt(SPAWN, "2.8")).toBe("stone");
    expect(surfaceAt({ x: -25, z: 0 }, "hall")).toBe("wood");
    expect(surfaceAt({ x: -15, z: 0 }, "hall")).toBe("stone");
    expect(surfaceAt({ x: -15, z: 0 }, "2.8")).toBe("wood");
  });
});

describe("music", () => {
  it("is full in front of the piece, fades with distance and stops at its reach", () => {
    expect(musicLevel(beside(lights, 0.5, -1), "2.9", lights)).toBe(1);
    expect(musicLevel(beside(lights, 3, -1), "2.9", lights)).toBeLessThan(0.5);
    expect(musicLevel(beside(lights, 7, -1), "2.9", lights)).toBe(0);
  });

  it("plays the piece you turn to when you stand between two", () => {
    const between = beside(shuffle, 1.1, 1);
    expect(audiblePiece(between, -EAST, "2.10", radio)).toBe(shuffle);
    expect(audiblePiece(between, facing(between, radio), "2.10", shuffle)).toBe(radio);
  });

  it("never lets a piece next door drown out the one you are looking at", () => {
    // These two stand on either side of the walls between the 2.9 and 2.10 wings.
    expect(audiblePiece(beside(fades, 1, -1), EAST, "2.9", shuffle)).toBe(fades);
    expect(audiblePiece(beside(shuffle, 1, 1), -EAST, "2.10", fades)).toBe(shuffle);
  });

  it("loads a room's music as you walk up to it, not from the entrance", () => {
    expect(MUSIC.some((candidate) => isNearRoom(SPAWN, candidate))).toBe(false);
    expect(MUSIC.filter((candidate) => isNearRoom({ x: -7, z: -8 }, candidate)).map(({ id }) => id)).toEqual([fades.id, lights.id]);
  });
});

describe("other people and the room", () => {
  it("makes steps quieter with distance and through a wall", () => {
    const ears = { x: 0, z: 0 };
    expect(stepLevel(ears, ears, true)).toBe(1);
    expect(stepLevel(ears, { x: 8, z: 0 }, true)).toBeLessThan(0.1);
    expect(stepLevel(ears, { x: 2, z: 0 }, false)).toBeLessThan(stepLevel(ears, { x: 2, z: 0 }, true));
    expect(stepLevel(ears, { x: 20, z: 0 }, true)).toBe(0);
  });

  it("puts sounds on the side they come from", () => {
    // Facing +z, +x is on your left.
    expect(panOf({ x: 0, z: 0 }, 0, { x: 5, z: 0 })).toBeLessThan(-0.7);
    expect(panOf({ x: 0, z: 0 }, Math.PI, { x: 5, z: 0 })).toBeGreaterThan(0.7);
    expect(panOf({ x: 0, z: 0 }, 0, { x: 0, z: 5 })).toBeCloseTo(0);
  });

  it("murmurs most in the hall", () => {
    expect(murmurLevel("hall")).toBeGreaterThan(murmurLevel("2.9"));
  });
});

describe("nextVariant", () => {
  it("reaches every variant but the last one", () => {
    const picks = [0, 0.3, 0.6, 0.99].map((random) => nextVariant(5, 2, random));
    expect(picks).toEqual([3, 4, 0, 1]);
  });
});
