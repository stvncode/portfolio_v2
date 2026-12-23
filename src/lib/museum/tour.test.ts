import { describe, expect, it } from "vitest";
import { EXHIBIT_IDS, MONA_LISA_ID, RELEASES } from "@/data/museum";
import { EXHIBIT_LINES, HIGHLIGHTS, WING_QUESTIONS } from "@/data/museum-tour";
import { angleDelta, collides } from "@/lib/town/movement";
import { buildWalkGrid, findPath } from "@/lib/town/pathfinding";
import { findSight } from "./interest";
import { BOUNDS, CAMERA_WALLS, OBSTACLES, PLAYER_RADIUS, SPAWN } from "./plan";
import { rayBoxes } from "./space";
import { continueTour, type RouteId, startTour, type Stop, type Tour } from "./tour";

const ROUTES: RouteId[] = ["highlights", "everything", ...RELEASES, "contributors"];
const STOPS = ROUTES.flatMap((route) => startTour(route).stops.map((stop) => ({ route, stop })));
const LONGEST_LINE = 170;
const EYE = 1.6;

describe("a tour", () => {
  it.each(ROUTES)("%s goes from the first stop to the end", (route) => {
    let tour: Tour | null = startTour(route);
    const { stops } = tour;
    const heard: string[] = [];
    for (let index = 0; index < stops.length; index += 1) {
      expect(tour).toMatchObject({ stop: index, phase: "walking", line: 0, answer: null });
      // You are there for one stop, and have to catch up for the next.
      tour = step(tour, { type: "arrived", together: index % 2 === 0 });
      if (index % 2) {
        expect(tour?.phase).toBe("waiting");
        tour = step(tour, { type: "joined" });
      }
      for (const _ of stops[index].says) {
        expect(tour?.phase).toBe("talking");
        heard.push(stops[index].says[tour?.line ?? -1]);
        tour = step(tour, { type: "next" });
      }
      if (stops[index].question) {
        expect(tour?.phase).toBe("asking");
        tour = step(tour, { type: "answer", index: 1 });
        expect(tour).toMatchObject({ phase: "answered", answer: 1 });
        tour = step(tour, { type: "next" });
      }
    }
    expect(tour).toBeNull();
    expect(heard).toEqual(stops.flatMap((stop) => stop.says));
  });

  it("skips straight to the next stop from anywhere, and ends after the last", () => {
    const tour = startTour("2.8");
    const talking = step(tour, { type: "arrived", together: true });
    expect(step(tour, { type: "skip" })).toMatchObject({ stop: 1, phase: "walking" });
    expect(step(talking, { type: "skip" })).toMatchObject({ stop: 1, phase: "walking", line: 0 });
    expect(continueTour({ ...tour, stop: tour.stops.length - 1 }, { type: "skip" })).toBeNull();
  });

  it("ignores what makes no sense right now", () => {
    const walking = startTour("2.8");
    const talking: Tour = { ...walking, phase: "talking" };
    const asking: Tour = { ...walking, stop: walking.stops.findIndex((stop) => stop.question), phase: "asking" };
    expect(continueTour(walking, { type: "next" })).toBe(walking);
    expect(continueTour(walking, { type: "joined" })).toBe(walking);
    expect(continueTour(talking, { type: "arrived", together: false })).toBe(talking);
    expect(continueTour(talking, { type: "answer", index: 0 })).toBe(talking);
    expect(continueTour(asking, { type: "next" })).toBe(asking);
    expect(continueTour(asking, { type: "answer", index: 3 })).toBe(asking);
  });
});

describe("the routes", () => {
  it("everything stops once at every exhibit", () => {
    expect(exhibitsOf("everything").sort()).toEqual([...EXHIBIT_IDS].sort());
  });

  it("highlights has the two best pieces of each wing, in walking order", () => {
    expect(exhibitsOf("highlights")).toEqual(RELEASES.flatMap((release) => HIGHLIGHTS[release]));
    for (const release of RELEASES) {
      const wing = exhibitsOf(release);
      const [first, second] = HIGHLIGHTS[release];
      expect(wing.indexOf(first), release).toBeLessThan(wing.indexOf(second));
    }
  });

  it("keeps the Mona Lisa for the end of the last wing", () => {
    expect(exhibitsOf("2.11").at(-1)).toBe(MONA_LISA_ID);
    expect(exhibitsOf("everything").at(-1)).toBe(MONA_LISA_ID);
  });

  it("ends the year in the contributors' room, at the empty frame", () => {
    for (const route of ["highlights", "everything", "contributors"] as const) {
      const finale = startTour(route).stops.slice(-4);
      expect(finale.map((stop) => stop.room), route).toEqual(Array(4).fill("contributors"));
      expect(finale.at(-1)?.at, route).toEqual({ kind: "display", id: "empty-frame" });
    }
  });

  it("asks one question in every wing", () => {
    for (const route of ["highlights", "everything"] as const) {
      const asked = startTour(route).stops.filter((stop) => stop.question);
      expect(asked.map((stop) => stop.room), route).toEqual([...RELEASES]);
    }
  });
});

describe("where you stand", () => {
  it("puts the guide and you on free floor you can walk to", () => {
    const grid = buildWalkGrid(BOUNDS, OBSTACLES, PLAYER_RADIUS + 0.1, 0.5);
    for (const { route, stop } of STOPS) {
      for (const spot of [stop.guide, stop.you]) {
        const name = `${route}: ${stop.title}`;
        expect(collides(spot.x, spot.z, PLAYER_RADIUS, OBSTACLES), name).toBe(false);
        expect(findPath(grid, SPAWN, spot).at(-1), name).toBe(spot);
      }
    }
  });

  it("puts the guide beside the piece, near you and turned to you", () => {
    for (const { stop } of STOPS) {
      const { guide, you, title } = stop;
      const apart = Math.hypot(guide.x - you.x, guide.z - you.z);
      expect(apart, title).toBeGreaterThan(1);
      expect(apart, title).toBeLessThan(5);
      expect(angleDelta(guide.facing, Math.atan2(you.x - guide.x, you.z - guide.z)), title).toBeCloseTo(0);
      const sight = findSight(stop.at ?? null);
      if (!sight) continue;
      const { rect } = sight;
      const edge = Math.hypot(
        Math.max(Math.abs(guide.x - rect.x) - rect.w / 2, 0),
        Math.max(Math.abs(guide.z - rect.z) - rect.d / 2, 0),
      );
      expect(edge, title).toBeGreaterThanOrEqual(0.69);
      expect(edge, title).toBeLessThanOrEqual(1.61);
    }
  });

  it("lets you see both the guide and the piece", () => {
    for (const { stop } of STOPS) {
      expect(sees(stop, stop.guide), stop.title).toBe(true);
      const sight = findSight(stop.at ?? null);
      if (sight) expect(sees(stop, sight.centre), stop.title).toBe(true);
    }
  });
});

describe("the words", () => {
  it("has two to four short lines at every stop, and up to three of its own for every exhibit", () => {
    for (const id of EXHIBIT_IDS) expect([2, 3], id).toContain(EXHIBIT_LINES[id]?.length);
    for (const { stop } of STOPS) {
      expect(stop.says.length, stop.title).toBeLessThanOrEqual(4);
      for (const line of stop.says) expect(line.length, line).toBeLessThanOrEqual(LONGEST_LINE);
    }
  });

  it("has questions with three answers, of which one is right", () => {
    for (const { ask, answers } of Object.values(WING_QUESTIONS)) {
      expect(answers, ask).toHaveLength(3);
      expect(answers.filter((answer) => answer.right), ask).toHaveLength(1);
      for (const text of [ask, ...answers.flatMap((answer) => [answer.text, answer.reply])]) {
        expect(text.length, text).toBeLessThanOrEqual(LONGEST_LINE);
      }
    }
  });
});

/** The tour after an event that must change it. */
function step(tour: Tour | null, event: Parameters<typeof continueTour>[1]): Tour | null {
  if (!tour) throw new Error("The tour is already over");
  const next = continueTour(tour, event);
  expect(next).not.toBe(tour);
  return next;
}

/** The exhibits a route stops at, in order. */
function exhibitsOf(route: RouteId): string[] {
  return startTour(route).stops.flatMap((stop) => stop.exhibit ?? []);
}

/** Whether no wall is between where you stand and a point in the room. */
function sees({ you }: Stop, target: { x: number; z: number }): boolean {
  const distance = Math.hypot(target.x - you.x, target.z - you.z);
  const direction = { x: (target.x - you.x) / distance, y: 0, z: (target.z - you.z) / distance };
  return rayBoxes({ x: you.x, y: EYE, z: you.z }, direction, CAMERA_WALLS, distance) > distance - 0.1;
}
