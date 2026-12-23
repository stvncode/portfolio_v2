import { describe, expect, it } from "vitest";
import { initialTier, lowerTier } from "./quality";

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

describe("lowerTier", () => {
  it("steps down to tier 0 and no further", () => {
    expect(lowerTier(2)).toBe(1);
    expect(lowerTier(1)).toBe(0);
    expect(lowerTier(0)).toBe(0);
  });
});
