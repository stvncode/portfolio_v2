import { describe, expect, it } from "vitest";
import { struggling } from "./quality";

describe("struggling", () => {
  it("keeps a tier that holds an even frame rate with the odd hitch", () => {
    expect(struggling([...Array(38).fill(8.3), 33.3, 50])).toBe(false);
    expect(struggling(Array(40).fill(16.7))).toBe(false);
  });

  it("drops a tier whose frames keep alternating between short and long", () => {
    expect(struggling(Array.from({ length: 40 }, (_, index) => (index % 2 ? 25 : 16.7)))).toBe(true);
  });
});
