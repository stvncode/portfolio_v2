import { EXHIBITS, findExhibit } from "@/data/museum";
import { CAST, type CastMember } from "@/data/museum-cast";
import { CURATOR, type Greetings, GUARD, GUIDE, type VisitorLines, VISITORS } from "@/data/museum-chat";
import { type Exchange, type Line, REMARKS } from "@/data/museum-remarks";
import type { Interest } from "./interest";
import type { RoomId } from "./space";
import type { RouteId } from "./tour";

/** What people do with their hands and head while they say something: clips from the people manifest. */
export type TalkClip =
  | "talk"
  | "talk_happy"
  | "talk_relaxed"
  | "nod"
  | "shrug"
  | "laugh"
  | "think"
  | "present"
  | "present_right"
  | "wave"
  | "clap"
  | "listen";

/** The situation a conversation starts in. */
export interface Moment {
  /** The exhibit they are looking at, if any. */
  at: string | null;
  /** The room you are both in. */
  room: RoomId;
  /** Exhibits you have looked at up close so far. */
  seen: ReadonlySet<string>;
  /** How many times you have talked to them before. */
  met: number;
}

/** What someone does for you, or you do, when you pick a reply. It ends the conversation. */
export type TalkAction =
  /** You walk over to something and look at it up close. */
  | { type: "look"; at: Interest }
  /** You walk to a room. */
  | { type: "go"; room: RoomId }
  /** The guide takes you round. */
  | { type: "tour"; route: RouteId };

export interface Reply {
  text: string;
  /** The beat that follows. Without it, or an action, the reply says goodbye. */
  next?: string;
  action?: TalkAction;
}

/** One thing they say, and what you can answer. */
export interface Beat {
  says: string;
  clip: TalkClip;
  replies: Reply[];
}

export interface Conversation {
  /** The id of the beat it opens with. */
  first: string;
  beats: Record<string, Beat>;
}

type DisplayId = Extract<Interest, { kind: "display" }>["id"];

const CONTRIBUTORS = "contributors" as RoomId;
const BYE: Reply = { text: "Just saying hello" };

/** What `who` has to say to you right now. */
export function converse(who: CastMember, moment: Moment): Conversation {
  switch (who.role) {
    case "guard":
      return guardTalk(moment);
    case "guide":
      return guideTalk(moment);
    case "curator":
      return curatorTalk(moment);
    case "visitor":
      return visitorTalk(who, moment);
  }
}

/** A visitor: the piece in front of them, their music at home and what you should see next. */
function visitorTalk(who: CastMember, moment: Moment): Conversation {
  const lines = VISITORS[who.id];
  const turn = CAST.indexOf(who) + moment.met;
  const setup = inTurn(lines.setups, moment.met);
  const next = recommendation(lines, moment, turn);
  const opening: Reply[] = [{ text: "What's your music like at home?", next: "setup" }];
  const beats: Record<string, Beat> = { ...exchange("setup", setup, setup.leadsTo, moment) };
  if (moment.at) {
    opening.unshift({ text: "What do you make of this one?", next: "piece" });
    Object.assign(beats, exchange("piece", inTurn(REMARKS[moment.at], turn), moment.at, moment));
  }
  if (next) {
    opening.push({ text: "What should I see next?", next: "next" });
    beats.next = { ...lineOf(next), replies: [lookAt(next.exhibit, moment), { text: "Maybe later" }] };
  }
  return { first: "hello", beats: { hello: { ...greeting(lines, moment.met), replies: [...opening, BYE] }, ...beats } };
}

/** The guard: the way to every room, a favourite piece and a chat. */
function guardTalk(moment: Moment): Conversation {
  const goTo = (text: string, room: RoomId): Reply[] => (room !== moment.room ? [{ text, action: { type: "go", room } }] : []);
  const { exhibit } = GUARD.favourite;
  return {
    first: "hello",
    beats: {
      hello: {
        ...greeting(GUARD, moment.met),
        replies: [
          { text: "Where is…?", next: "where" },
          { text: "What's your favourite piece?", next: "favourite" },
          { text: "How's the job?", next: "chat" },
          BYE,
        ],
      },
      where: {
        ...GUARD.where,
        replies: [
          { text: "Spring or summer", next: "early" },
          { text: "Autumn or winter", next: "late" },
          ...goTo("The contributors' room", CONTRIBUTORS),
          { text: "I'll find my own way" },
        ],
      },
      early: {
        says: "From the main doors, spring is the arch on your left. Summer is straight ahead, the left one of the two.",
        clip: "present",
        replies: [...goTo("Take me to spring", "2.8"), ...goTo("Take me to summer", "2.9"), { text: "Got it, thanks" }],
      },
      late: {
        says: "From the main doors, autumn is straight ahead, the right one of the two. Winter is the arch on your right.",
        clip: "present_right",
        replies: [...goTo("Take me to autumn", "2.10"), ...goTo("Take me to winter", "2.11"), { text: "Got it, thanks" }],
      },
      favourite: { ...lineOf(GUARD.favourite), replies: [lookAt(exhibit, moment), { text: "Good to know" }] },
      ...exchange("chat", inTurn(GUARD.chats, moment.met), exhibit, moment),
    },
  };
}

/** The guide: every tour there is, or a polite no. */
function guideTalk(moment: Moment): Conversation {
  const tour = (text: string, route: RouteId): Reply => ({ text, action: { type: "tour", route } });
  return {
    first: "hello",
    beats: {
      hello: {
        ...greeting(GUIDE, moment.met),
        replies: [
          tour("The highlights, about 6 minutes", "highlights"),
          tour("Everything, about 20 minutes", "everything"),
          { text: "Just one room, please", next: "rooms" },
          { text: "No thank you, I'll wander" },
        ],
      },
      rooms: {
        ...GUIDE.rooms,
        replies: [
          { text: "Spring or summer", next: "early" },
          { text: "Autumn or winter", next: "late" },
          tour("The people who made it", "contributors"),
          { text: "On second thought, I'll wander" },
        ],
      },
      early: {
        says: "Spring brought the speakers together and started a party. Summer is all about the music itself.",
        clip: "talk_happy",
        replies: [tour("Spring, please", "2.8"), tour("Summer, please", "2.9"), { text: "I'll look around by myself" }],
      },
      late: {
        says: "Autumn is the playful one, with a quiz and a radio booth. Winter makes the whole house feel at home.",
        clip: "talk_happy",
        replies: [tour("Autumn, please", "2.10"), tour("Winter, please", "2.11"), { text: "I'll look around by myself" }],
      },
    },
  };
}

/** The curator: the contributors' room in numbers, and how to get into it yourself. */
function curatorTalk(moment: Moment): Conversation {
  const show = (text: string, id: DisplayId): Reply => ({ text, action: { type: "look", at: { kind: "display", id } } });
  const portrait: Reply = { text: "How do I get my own portrait?", next: "portrait" };
  return {
    first: "hello",
    beats: {
      hello: {
        ...greeting(CURATOR, moment.met),
        replies: [{ text: "Who are all these people?", next: "room" }, { text: "What was the busiest day?", next: "busiest" }, portrait, BYE],
      },
      room: { ...CURATOR.room, replies: [show("Show me the wall of names", "names"), portrait, { text: "I'll have a look around" }] },
      busiest: {
        ...CURATOR.busiest,
        replies: [show("Show me the skyline", "skyline"), { text: "And the quiet days?", next: "quiet" }, { text: "Thank you, Remy" }],
      },
      quiet: { ...CURATOR.quiet, replies: [show("Show me the skyline", "skyline"), { text: "I'll drink to that" }] },
      portrait: { ...CURATOR.portrait, replies: [show("Show me the empty frame", "empty-frame"), { text: "I'll think about it" }] },
    },
  };
}

/** The beats of an exchange: the question under `id`, and what they say to each answer, leading on to `exhibit`. */
function exchange(id: string, { says, clip, answers }: Exchange, exhibit: string, moment: Moment): Record<string, Beat> {
  const beats: Record<string, Beat> = {
    [id]: { says, clip, replies: [...answers.map(({ text }, index) => ({ text, next: `${id}-${index}` })), { text: "I'll leave you to it" }] },
  };
  answers.forEach((answer, index) => {
    beats[`${id}-${index}`] = { ...lineOf(answer), replies: [lookAt(exhibit, moment), { text: "Nice talking to you" }] };
  });
  return beats;
}

/** An exhibit you haven't seen and aren't standing at: one of their own picks, or else any. Undefined once you've seen it all. */
function recommendation(lines: VisitorLines, { at, seen }: Moment, turn: number): VisitorLines["picks"][number] | undefined {
  const isNew = (id: string) => id !== at && !seen.has(id);
  const picks = lines.picks.filter((pick) => isNew(pick.exhibit));
  if (picks.length > 0) return inTurn(picks, turn);
  const left = EXHIBITS.filter((exhibit) => isNew(exhibit.id));
  if (left.length === 0) return undefined;
  const { id, title, plaque } = inTurn(left, turn);
  return { exhibit: id, clip: "present", says: `Did you miss '${title}'? ${plaque}` };
}

/** The reply that takes you to an exhibit, worded for whether you're in front of it, have seen it or haven't. */
function lookAt(id: string, { at, seen }: Moment): Reply {
  const action: TalkAction = { type: "look", at: { kind: "exhibit", id } };
  if (id === at) return { text: "Let me take a closer look", action };
  return { text: `${seen.has(id) ? "Back to" : "Show me"} '${findExhibit(id)?.title}'`, action };
}

/** Their opening line: the first time, and then each of the others in turn. */
function greeting({ hello, again }: Greetings, met: number): Line {
  return met === 0 ? hello : inTurn(again, met - 1);
}

/** Only what is said and how, without the rest of what `line` carries. */
function lineOf({ says, clip }: Line): Line {
  return { says, clip };
}

/** The item whose turn it is, round and round the list. */
function inTurn<T>(items: T[], turn: number): T {
  return items[turn % items.length];
}
