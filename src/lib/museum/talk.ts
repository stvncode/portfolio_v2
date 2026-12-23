import type { CastMember } from "@/data/museum-cast";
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

/** What `who` has to say to you right now. */
export function converse(who: CastMember, moment: Moment): Conversation {
  return { first: "hello", beats: { hello: { says: `Hello, I'm ${who.name}.`, clip: "talk", replies: [{ text: "Goodbye" }] } } };
}
