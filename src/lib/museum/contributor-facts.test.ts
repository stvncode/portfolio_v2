import { describe, expect, it } from "vitest";
import contributors from "@/data/museum-contributors.json";
import { DAYS, ordinal, PORTRAITS, sumUpDays } from "./contributor-facts";

describe("contributor facts", () => {
  it("spells ranks, the teens included", () => {
    expect([1, 2, 3, 4, 11, 12, 13, 20, 21, 111].map(ordinal)).toEqual([
      "1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "20th", "21st", "111th",
    ]);
  });

  it("ranks portraits by what they had merged", () => {
    const counts = PORTRAITS.map((portrait) => portrait.merged);
    expect(counts).toEqual([...counts].sort((a, b) => b - a));
  });

  it("dates the busiest day across a leap day", () => {
    const days = Array.from({ length: 70 }, (_, day) => (day === 60 ? 9 : 1));
    expect(sumUpDays(days, "2026-01-01").busiest).toEqual({ date: "2026-03-02", merged: 9 });
    expect(sumUpDays(days, "2024-01-01").busiest.date).toBe("2024-03-01");
  });

  it("adds the days up to the total of the data", () => {
    expect(sumUpDays(DAYS).total).toBe(contributors.merged);
  });
});
