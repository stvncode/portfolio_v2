import type { Release } from "@/data/museum";
import type { Interest } from "./interest";
import type { RoomId, ViewSpot } from "./space";

/** The best pieces of every room, everything there is, or one room. */
export type RouteId = "highlights" | "everything" | Release | "contributors";

export interface Question {
  ask: string;
  answers: { text: string; right: boolean; reply: string }[];
}

/** One place the guide takes you to. */
export interface Stop {
  room: RoomId;
  /** The exhibit it is about; null for a room's introduction and the goodbye. */
  exhibit: string | null;
  /** What the camera frames together with the guide; left out for introductions. */
  at?: Interest;
  title: string;
  /** What the guide says there, one line at a time. */
  says: string[];
  /** Asked once everything is said. */
  question?: Question;
  /** Where the guide stands: beside what it is about, turned to you. */
  guide: ViewSpot;
  /** Where you stand. */
  you: ViewSpot;
}

export type TourPhase =
  /** The guide is on the way to the stop. */
  | "walking"
  /** The guide is there and you aren't. */
  | "waiting"
  | "talking"
  | "asking"
  /** You answered: the guide reacts. */
  | "answered";

/** A tour in progress. */
export interface Tour {
  route: RouteId;
  stops: Stop[];
  /** The stop you are at or on the way to. */
  stop: number;
  phase: TourPhase;
  /** The line of `says` the guide is at. */
  line: number;
  /** The answer you picked. */
  answer: number | null;
}

export type TourEvent =
  /** The guide has reached the stop, and whether you are there too. */
  | { type: "arrived"; together: boolean }
  /** You have joined the guide. */
  | { type: "joined" }
  /** On to the next line, the question or the next stop. */
  | { type: "next" }
  | { type: "answer"; index: number }
  /** Straight on to the next stop. */
  | { type: "skip" };

/** A tour along `route`, about to set off for its first stop. */
export function startTour(route: RouteId): Tour {
  return { route, stops: [], stop: 0, phase: "walking", line: 0, answer: null };
}

/** The tour after `event`; null once it is over. */
export function continueTour(tour: Tour, event: TourEvent): Tour | null {
  return event.type === "skip" ? null : tour;
}
