import { describe, expect, it } from "vitest";
import type { Point } from "@/lib/town/pathfinding";
import { type Sight, SIGHTS } from "./interest";
import { closeUp, type Lens, type Shot, tourShot } from "./shots";
import { startTour } from "./tour";

const SCREENS: { name: string; fov: number; aspect: number; panel: Lens["covered"]; card: Lens["covered"] }[] = [
  { name: "phone", fov: 60, aspect: 390 / 844, panel: { right: 0, bottom: 0.5 }, card: { right: 0, bottom: 0.3 } },
  { name: "phone on its side", fov: 45, aspect: 844 / 390, panel: { right: 0.52, bottom: 0 }, card: { right: 0.52, bottom: 0 } },
  { name: "tablet", fov: 60, aspect: 820 / 1180, panel: { right: 0, bottom: 0.5 }, card: { right: 0, bottom: 0.21 } },
  { name: "desktop", fov: 45, aspect: 1440 / 900, panel: { right: 0.3, bottom: 0 }, card: { right: 0, bottom: 0.28 } },
];
const PRINTS = SIGHTS.filter(isPrint);
const STOPS = startTour("everything").stops.flatMap(({ sight, guide, you }) => (sight && isPrint(sight) ? [{ sight, guide, you }] : []));
/** Half as wide as the guide stands there, in metres. */
const SHOULDER = 0.3;
const ROUNDING = 0.001;

describe.each(SCREENS)("on a $name", ({ fov, aspect, panel, card }) => {
  it("shows all of a print beside the panel", () => {
    for (const sight of PRINTS) {
      const free = freeAt(closeUp(sight, { fov, aspect, covered: panel }, 0), aspect, panel);
      expect(sight.size.w, sight.interest.id).toBeLessThanOrEqual(free.w + ROUNDING);
      expect(sight.size.h, sight.interest.id).toBeLessThanOrEqual(free.h + ROUNDING);
    }
  });

  it("shows all of the guide beside a print", () => {
    for (const { sight, guide, you } of STOPS) {
      const shot = tourShot(sight, guide, you, { fov, aspect, covered: card });
      const [x, z] = [guide.x - shot.target.x, guide.z - shot.target.z];
      const { normal } = sight;
      const free = freeAt(shot, aspect, card, x * normal.x + z * normal.z);
      expect(Math.abs(x * normal.z - z * normal.x) + SHOULDER, sight.interest.id).toBeLessThanOrEqual(free.w / 2);
    }
  });

  it("shows the guide beside a 3D piece", () => {
    for (const { sight, guide, you } of startTour("everything").stops) {
      if (!sight || isPrint(sight)) continue;
      const shot = tourShot(sight, guide, you, { fov, aspect, covered: card });
      const [ahead, side] = seenFrom(shot, guide);
      const half = Math.tan((shot.fov! * Math.PI) / 360) * ahead * aspect * (1 - card.right);
      expect(Math.abs(side), sight.interest.id).toBeLessThan(half);
    }
  });

  it("doesn't cut into the floor beside the tour's card", () => {
    // The middle of the picture is as far up as the card covers; a card on an upright screen leaves nothing beside it.
    const below = aspect > 1 ? 1 + card.bottom : 1 - card.bottom;
    for (const { sight, guide, you } of STOPS) {
      const shot = tourShot(sight, guide, you, { fov, aspect, covered: card });
      const drop = Math.tan((shot.fov! * Math.PI) / 360) * below;
      expect(shot.near, sight.interest.id).toBeLessThanOrEqual(shot.position.y / drop + ROUNDING);
    }
  });

  it("doesn't cut into the floor you see to look past what is in the way", () => {
    for (const sight of PRINTS) {
      const shot = closeUp(sight, { fov, aspect, covered: panel }, 0);
      const drop = freeAt(shot, aspect, panel).h / 2 / distanceOf(shot);
      expect(shot.near, sight.interest.id).toBeLessThanOrEqual(shot.position.y / drop + ROUNDING);
    }
  });
});

function isPrint(sight: Sight): sight is Sight & { normal: Point } {
  return sight.normal !== null && sight.size.d === 0;
}

function distanceOf({ position, target }: Shot): number {
  return Math.hypot(position.x - target.x, position.y - target.y, position.z - target.z);
}

/** How far ahead of the camera someone on the floor is, at the height it looks at them from, and how far aside. */
function seenFrom({ position, target }: Shot, { x, z }: Point): [ahead: number, side: number] {
  const [dx, dz] = [target.x - position.x, target.z - position.z];
  const level = Math.hypot(dx, dz);
  const [ox, oz] = [x - position.x, z - position.z];
  return [(ox * dx + oz * dz) / level, (ox * dz - oz * dx) / level];
}

/** How wide and high the free part of the picture is, `nearer` metres in front of what the camera looks at. */
function freeAt(shot: Shot, aspect: number, covered: Lens["covered"], nearer = 0): { w: number; h: number } {
  const high = 2 * Math.tan((shot.fov! * Math.PI) / 360) * (distanceOf(shot) - nearer);
  return { w: high * aspect * (1 - covered.right), h: high * (1 - covered.bottom) };
}
