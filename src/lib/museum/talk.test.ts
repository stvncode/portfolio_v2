import { describe, expect, it } from "vitest";
import { EXHIBIT_IDS } from "@/data/museum";
import { CAST, castMember } from "@/data/museum-cast";
import contributors from "@/data/museum-contributors.json";
import { REMARKS } from "@/data/museum-remarks";
import type { RoomId } from "./space";
import { type Beat, type Conversation, converse, type Moment, type Reply } from "./talk";

const ROOMS = ["hall", "2.8", "2.11", "contributors"] as RoomId[];
const SEEN = [[], EXHIBIT_IDS.slice(0, 12), EXHIBIT_IDS.slice(1), EXHIBIT_IDS].map((ids) => new Set(ids));
const MOMENTS: Moment[] = [0, 1, 2, 3, 4].flatMap((met) =>
  SEEN.flatMap((seen) => [
    ...ROOMS.map((room) => ({ at: null, room, seen, met })),
    ...EXHIBIT_IDS.map((at) => ({ at, room: "hall" as const, seen, met })),
  ]),
);
const TALKS = CAST.flatMap((who) => MOMENTS.map((moment) => ({ who, moment, conversation: converse(who, moment) })));

describe("remarks", () => {
  it.each(EXHIBIT_IDS)("has two or more about %s, each a question with answers", (id) => {
    expect(REMARKS[id].length).toBeGreaterThanOrEqual(2);
    for (const remark of REMARKS[id]) {
      expect(remark.says).toMatch(/\?$/);
      expect(remark.answers.length).toBeGreaterThanOrEqual(2);
    }
  });

  it("belong to an exhibit", () => {
    expect(Object.keys(REMARKS).sort()).toEqual([...EXHIBIT_IDS].sort());
  });
});

describe("converse", () => {
  it("only leads to beats that exist, all within three beats", () => {
    for (const { conversation } of TALKS) {
      const depths = depthsOf(conversation);
      expect(Object.keys(depths).sort()).toEqual(Object.keys(conversation.beats).sort());
      expect(Math.max(...Object.values(depths))).toBeLessThanOrEqual(3);
    }
  });

  it("keeps every text within its limit", () => {
    const beats = TALKS.flatMap(({ conversation }) => Object.values(conversation.beats));
    const lines = Array.from(new Set(beats.map((beat) => beat.says)));
    const replies = Array.from(new Set(beats.flatMap((beat) => beat.replies.map((reply) => reply.text))));
    expect(lines.filter((line) => line.length > 200)).toEqual([]);
    expect(replies.filter((reply) => reply.length > 45)).toEqual([]);
    expect([...lines, ...replies].filter((text) => /[—–]|undefined|NaN/.test(text))).toEqual([]);
  });

  it("offers two to four different replies, one of them a goodbye", () => {
    for (const { conversation } of TALKS) {
      for (const { replies } of Object.values(conversation.beats)) {
        expect(replies.length).toBeGreaterThanOrEqual(2);
        expect(replies.length).toBeLessThanOrEqual(4);
        expect(new Set(replies.map((reply) => reply.text)).size).toBe(replies.length);
        expect(replies.some((reply) => !reply.next && !reply.action)).toBe(true);
      }
    }
  });

  it("never opens the same way twice in a row", () => {
    for (const who of CAST) {
      const openings = [0, 1, 2, 3, 4, 5, 6].map((met) => opening(converse(who, { ...MOMENTS[0], met })).says);
      openings.slice(1).forEach((says, index) => expect(says).not.toBe(openings[index]));
    }
  });

  it("recommends a piece you haven't seen, for as long as there is one", () => {
    for (const { who, moment, conversation } of TALKS) {
      if (who.role !== "visitor") continue;
      const left = EXHIBIT_IDS.filter((id) => id !== moment.at && !moment.seen.has(id));
      const picked = (conversation.beats.next?.replies ?? []).flatMap(exhibitOf);
      expect(picked).toHaveLength(left.length > 0 ? 1 : 0);
      expect(picked.every((id) => left.includes(id))).toBe(true);
    }
  });

  it("lets visitors talk about the piece in front of them", () => {
    const { beats } = converse(castMember("kim"), { ...MOMENTS[0], at: "smart-shuffle" });
    expect(REMARKS["smart-shuffle"].map((remark) => remark.says)).toContain(beats.piece.says);
  });

  it("lets the guard point to every room but the one you're in", () => {
    const rooms = (room: RoomId) => actionsOf("frankie", room).flatMap((action) => (action.type === "go" ? [action.room as string] : []));
    expect(rooms("hall").sort()).toEqual(["2.10", "2.11", "2.8", "2.9", "contributors"]);
    expect(rooms("2.8")).not.toContain("2.8");
  });

  it("lets the guide start every tour", () => {
    const routes = actionsOf("jules", "hall").flatMap((action) => (action.type === "tour" ? [action.route as string] : []));
    expect(routes.sort()).toEqual(["2.10", "2.11", "2.8", "2.9", "contributors", "everything", "highlights"]);
  });

  it("lets the curator show every display, with the numbers of the year", () => {
    const { beats } = converse(castMember("remy"), MOMENTS[0]);
    const shown = Object.values(beats).flatMap((beat) => beat.replies.flatMap((reply) => (reply.action?.type === "look" ? [reply.action.at.id] : [])));
    expect(new Set(shown)).toEqual(new Set(["names", "skyline", "empty-frame"]));
    expect(beats.room.says).toContain(contributors.merged.toLocaleString("en-GB"));
    expect(beats.busiest.says).toContain(String(Math.max(...contributors.days)));
  });
});

/** The beat a conversation opens with. */
function opening({ first, beats }: Conversation): Beat {
  return beats[first];
}

/** How many beats deep each beat you can get to is, by the longest way there. */
function depthsOf(conversation: Conversation): Record<string, number> {
  const depths: Record<string, number> = {};
  const visit = (id: string, depth: number) => {
    if (depth > 10) throw new Error(`"${id}" goes round in circles`);
    if (!conversation.beats[id]) throw new Error(`There is no beat "${id}"`);
    depths[id] = Math.max(depths[id] ?? 0, depth);
    for (const reply of conversation.beats[id].replies) if (reply.next) visit(reply.next, depth + 1);
  };
  visit(conversation.first, 1);
  return depths;
}

/** Everything someone can do for you on a first meeting in `room`. */
function actionsOf(who: string, room: RoomId) {
  const { beats } = converse(castMember(who), { ...MOMENTS[0], room });
  return Object.values(beats).flatMap((beat) => beat.replies.flatMap((reply) => reply.action ?? []));
}

/** The exhibit a reply takes you to, if any. */
function exhibitOf(reply: Reply): string[] {
  return reply.action?.type === "look" && reply.action.at.kind === "exhibit" ? [reply.action.at.id] : [];
}
