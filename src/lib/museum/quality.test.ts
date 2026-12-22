import { describe, expect, it } from "vitest";
import { initialTier, stepTier } from "./quality";

const DESKTOP = { coarsePointer: false, shortSide: 1080, cores: 8, memory: 8 };

describe("initialTier", () => {
  it("starts touch devices and small screens on tier 0", () => {
    expect(initialTier({ ...DESKTOP, coarsePointer: true })).toBe(0);
    expect(initialTier({ ...DESKTOP, shortSide: 420 })).toBe(0);
  });

  it("starts weaker computers on tier 1", () => {
    expect(initialTier({ ...DESKTOP, cores: 4 })).toBe(1);
    expect(initialTier({ ...DESKTOP, memory: 4 })).toBe(1);
  });

  it("starts capable computers on tier 2, also when they don't report cores or memory", () => {
    expect(initialTier(DESKTOP)).toBe(2);
    expect(initialTier({ coarsePointer: false, shortSide: 1080 })).toBe(2);
  });
});

describe("stepTier", () => {
  it("steps down to tier 0 and no further", () => {
    expect(stepTier(2, -1, 2)).toBe(1);
    expect(stepTier(0, -1, 2)).toBe(0);
  });

  it("climbs at most one tier above where the device started", () => {
    expect(stepTier(0, 1, 0)).toBe(1);
    expect(stepTier(1, 1, 0)).toBe(1);
    expect(stepTier(2, 1, 2)).toBe(2);
  });
});
