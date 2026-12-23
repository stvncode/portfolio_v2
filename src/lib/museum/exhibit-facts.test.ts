import { describe, expect, it } from "vitest";
import { EXHIBITS, WINGS } from "@/data/museum";
import { SHOTS } from "@/data/museum-shots";
import { dayAndMonth, exhibitsBeside, historyOf, partName, releasePost, roomTitle } from "./exhibit-facts";

describe("exhibit facts", () => {
  it("has a history and a release post for every exhibit", () => {
    for (const { id } of EXHIBITS) {
      expect(historyOf(id)?.milestones.length, id).toBeGreaterThan(0);
      expect(releasePost(id), id).toBeDefined();
    }
  });

  it("stays in the room when stepping to the next exhibit", () => {
    const { exhibits } = WINGS[1];
    expect(exhibitsBeside(exhibits[0])).toEqual({ previous: undefined, next: exhibits[1] });
    expect(exhibitsBeside(exhibits[exhibits.length - 1]).next).toBeUndefined();
  });

  it("writes dates and names out", () => {
    expect(dayAndMonth("2026-02-12")).toBe("12 February");
    expect(dayAndMonth("2025-09-27")).toBe("27 September 2025");
    expect(roomTitle("2.8")).toBe("Spring · 2.8");
    expect(SHOTS["party-mode-dashboard"].parts.map(partName)).toEqual(["Main view", "Guest boost", "Guest search"]);
  });
});
