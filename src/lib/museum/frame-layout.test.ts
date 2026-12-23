import { describe, expect, it } from "vitest";
import type { ArtLayout, ArtPart } from "@/data/museum-shots";
import { type FrameLayout, INSET_HEIGHT, layoutFrame, type PartRect, ROW_GAP } from "./frame-layout";

const EPSILON = 1e-9;

describe("frame layout", () => {
  it("fits a single shot in the window at its own aspect ratio, centred", () => {
    const frame = layout("single", [part(null, 2048, 1280)], [3.8, 2.4]);
    const [shot] = frame.parts;
    expect(shot.w / shot.h).toBeCloseTo(2048 / 1280);
    expect([shot.x, shot.y]).toEqual([0, 0]);
    expect(Math.max(shot.w / frame.window.w, shot.h / frame.window.h)).toBeCloseTo(1);
  });

  it("hangs a row at one height with even gaps, centred in the window", () => {
    const frame = layout("row", [part("detail", 2048, 1280), part("grid", 2048, 1600)], [6.2, 1.9]);
    const [left, right] = frame.parts;
    expect(left.h).toBeCloseTo(right.h);
    expect(right.x - right.w / 2 - (left.x + left.w / 2)).toBeCloseTo(ROW_GAP);
    expect(left.x - left.w / 2).toBeCloseTo(-(right.x + right.w / 2));
    for (const rect of frame.parts) expect(inside(rect, frame), rect.name ?? "main").toBe(true);
  });

  it("lays insets over the main shot's lower right corner, in order", () => {
    const frame = layout(
      "inset",
      [part(null, 2048, 1280), part("guest-boost", 942, 2048), part("guest-search", 942, 2048)],
      [4.2, 2.6],
    );
    const [main, first, second] = frame.parts;
    expect(main.inset).toBe(false);
    for (const phone of [first, second]) {
      expect(phone.inset).toBe(true);
      expect(phone.h).toBeCloseTo(main.h * INSET_HEIGHT);
      expect(phone.x).toBeGreaterThan(0);
      expect(phone.y).toBeLessThan(0);
      expect(inside(phone, { window: { w: main.w, h: main.h } })).toBe(true);
    }
    expect(first.x + first.w / 2).toBeLessThan(second.x - second.w / 2);
  });

  it("tiles a grid without overlaps, with the last row centred", () => {
    const tiles = Array.from({ length: 13 }, (_, index) => part(`tile-${index}`, 800, 800));
    const frame = layout("grid", tiles, [7.2, 3.4]);
    const rows = Map.groupBy(frame.parts, (rect) => rect.y.toFixed(6));
    const [first, ...others] = Array.from(rows.values());
    const last = others.at(-1) ?? first;
    expect(first.length).toBeGreaterThan(last.length);
    expect(last.reduce((sum, rect) => sum + rect.x, 0) / last.length).toBeCloseTo(0);
    for (const rect of frame.parts) {
      expect(inside(rect, frame), rect.name ?? "main").toBe(true);
      expect([rect.w, rect.h]).toEqual([frame.parts[0].w, frame.parts[0].h]);
      for (const other of frame.parts) {
        if (other !== rect) expect(overlaps(rect, other), `${rect.name} / ${other.name}`).toBe(false);
      }
    }
  });
});

/** The layout of an artwork made of `parts`. */
function layout(kind: ArtLayout, parts: ArtPart[], size: [number, number]): FrameLayout {
  return layoutFrame({ layout: kind, parts }, size);
}

/** A screenshot part of the given pixel size. */
function part(name: string | null, width: number, height: number): ArtPart {
  return { name, src: `/${name}.webp`, srcSmall: `/${name}.webp`, width, height };
}

/** True when the rect lies within the frame's window. */
function inside(rect: PartRect, frame: Pick<FrameLayout, "window">): boolean {
  return (
    Math.abs(rect.x) + rect.w / 2 <= frame.window.w / 2 + EPSILON &&
    Math.abs(rect.y) + rect.h / 2 <= frame.window.h / 2 + EPSILON
  );
}

/** True when the rects share more than an edge. */
function overlaps(a: PartRect, b: PartRect): boolean {
  return Math.abs(a.x - b.x) < (a.w + b.w) / 2 - EPSILON && Math.abs(a.y - b.y) < (a.h + b.h) / 2 - EPSILON;
}
