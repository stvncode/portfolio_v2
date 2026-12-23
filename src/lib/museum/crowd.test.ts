import { describe, expect, it } from "vitest";
import { CAST } from "@/data/museum-cast";
import { angleDelta, collides } from "@/lib/town/movement";
import type { Point } from "@/lib/town/pathfinding";
import manifest from "../../../public/museum/bake-manifest.json";
import { type Actor, BODY_RADIUS, type ClipFacts, createCrowd } from "./crowd";
import { BENCHES, benchRect, OBSTACLES, SPAWN } from "./plan";
import { route } from "./route";
import { followPath } from "./walker";

const STEP = 1 / 20;
const FAR_AWAY = { x: 1000, z: 1000 };
const CHATTING = ["talk", "talk_relaxed", "talk_happy", "present", "listen"];
const { avatars, clips } = manifest.people as unknown as {
  avatars: Record<string, { gender: "m" | "f" }>;
  clips: Record<"m" | "f", { clips: Record<string, ClipFacts> }>;
};
const PEOPLE = CAST.map((member) => ({ member, clips: clips[avatars[member.avatar].gender].clips }));

describe("the crowd", () => {
  it("sees the whole museum without getting stuck, or walking through things, each other and you", () => {
    const crowd = createCrowd(PEOPLE);
    const you = { x: SPAWN.x, z: SPAWN.z };
    const stops = [{ x: -28, z: 0 }, { x: -7, z: -28 }, { x: 7, z: -28 }, { x: 28, z: 0 }, { x: 0, z: 5 }];
    let path: Point[] = [];
    let stop = 0;
    const problems: string[] = [];
    const rooms: Record<string, Set<string>> = {};
    const anchors = new Map(crowd.actors.map((actor) => [actor.id, { x: actor.x, z: actor.z, since: 0 }]));
    for (let time = 0; time < 300; time += STEP) {
      if (path.length === 0) path = route(you, stops[(stop += 1) % stops.length]);
      const move = followPath(you, path, 1.5 * STEP);
      you.x += move.x * move.step;
      you.z += move.z * move.step;
      crowd.step(STEP, you);
      for (const actor of crowd.actors) {
        if (actor.member.role === "visitor") (rooms[actor.room] ??= new Set()).add(actor.id);
        if (!byBench(actor) && collides(actor.x, actor.z, BODY_RADIUS - 0.01, OBSTACLES)) problems.push(`${actor.id} is in a wall at ${time}`);
        const anchor = anchors.get(actor.id)!;
        if (actor.pace === 0 || Math.hypot(actor.x - anchor.x, actor.z - anchor.z) > 0.3) anchors.set(actor.id, { x: actor.x, z: actor.z, since: time });
        else if (time - anchor.since > 5) problems.push(`${actor.id} walks on the spot at ${time}`);
        for (const other of crowd.actors) {
          if (other.id > actor.id && !onBench(other) && !onBench(actor) && apart(actor, other) < BODY_RADIUS) problems.push(`${actor.id} is in ${other.id} at ${time}`);
        }
      }
    }
    expect(problems).toEqual([]);
    for (const room of ["hall", "2.8", "2.9", "2.10", "2.11"]) expect(rooms[room]?.size ?? 0, room).toBeGreaterThan(2);
  });

  it("sits people down on a bench and gets them up again in one smooth move", () => {
    const crowd = createCrowd(PEOPLE);
    const sat = new Set<string>();
    const rose = new Set<string>();
    const last = new Map<string, { clip: string } & Point>();
    for (let time = 0; time < 300; time += STEP) {
      crowd.step(STEP, FAR_AWAY);
      for (const actor of crowd.actors) {
        const before = last.get(actor.id);
        // The clips move the hips; only the changes from one clip to the next may move the person at once.
        if (before?.clip === actor.clip) expect(apart(before, actor)).toBeLessThan(0.15);
        if (before?.clip === "sit_down" && actor.clip === "sit") sat.add(actor.id);
        if (before?.clip === "stand_up" && actor.clip !== "stand_up") rose.add(actor.id);
        if (actor.seated) expect(Math.min(...BENCHES.map((bench) => apart(bench, actor)))).toBeLessThan(0.7);
        last.set(actor.id, { clip: actor.clip, x: actor.x, z: actor.z });
      }
    }
    expect(sat.size).toBeGreaterThan(2);
    expect(rose.size).toBeGreaterThan(1);
  });

  it("sends visitors home, and nobody goes on talking to them", () => {
    const crowd = createCrowd(PEOPLE);
    const visitors = crowd.actors.filter(({ member }) => member.role === "visitor");
    const chatting = () => visitors.filter(({ clip }) => CHATTING.includes(clip));
    while (chatting().length < 2) crowd.step(STEP, FAR_AWAY);
    const [stays, leaves] = chatting();
    crowd.admit(visitors.indexOf(leaves));
    expect(crowd.actors).not.toContain(leaves);
    expect(crowd.actors).toContain(stays);
    expect(CHATTING).not.toContain(stays.clip);
  });

  it("stops for you and turns to you, then goes on", () => {
    const crowd = createCrowd(PEOPLE);
    const actor = crowd.actors.find(({ id }) => id === "kim")!;
    while (actor.pace < 0.5) crowd.step(STEP, FAR_AWAY);
    const you = { x: actor.x + 1.2, z: actor.z };
    crowd.hold("kim");
    run(crowd, 3, you);
    const from = { x: actor.x, z: actor.z };
    run(crowd, 20, you);
    expect(apart(from, actor)).toBeLessThan(0.01);
    expect(Math.abs(angleDelta(actor.heading, Math.PI / 2))).toBeLessThan(0.05);
    crowd.act("kim", "laugh");
    expect(actor.clip).toBe("laugh");
    crowd.release("kim");
    run(crowd, 60, FAR_AWAY);
    expect(apart(from, actor)).toBeGreaterThan(0.5);
  });

  it("sends the guide somewhere, to wait there, and back to the desk", () => {
    const crowd = createCrowd(PEOPLE);
    const guide = crowd.actors.find(({ id }) => id === "jules")!;
    const desk = { x: guide.x, z: guide.z };
    const spot = { x: -17, z: 5, facing: 1 };
    crowd.send("jules", spot);
    expect(crowd.arrived("jules")).toBe(false);
    run(crowd, 60, FAR_AWAY);
    expect(crowd.arrived("jules")).toBe(true);
    expect(apart(guide, spot)).toBeLessThan(0.3);
    run(crowd, 120, FAR_AWAY);
    expect(crowd.arrived("jules")).toBe(true);
    crowd.send("jules", null);
    run(crowd, 60, FAR_AWAY);
    expect(apart(guide, desk)).toBeLessThan(0.3);
  });
});

function run(crowd: ReturnType<typeof createCrowd>, seconds: number, you: Point) {
  for (let time = 0; time < seconds; time += STEP) crowd.step(STEP, you);
}

function apart(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

/** Sitting, or on the way down or up. */
function onBench(actor: Actor): boolean {
  return actor.seated || actor.clip === "sit_down" || actor.clip === "stand_up";
}

/** On a bench, or taking the first step away from it. */
function byBench(actor: Actor): boolean {
  return onBench(actor) || collides(actor.x, actor.z, BODY_RADIUS, BENCHES.map(benchRect));
}
