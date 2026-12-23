import { findExhibit, GUIDE_LINES, type Release, RELEASES, WINGS } from "@/data/museum";
import contributors from "@/data/museum-contributors.json";
import { CONTRIBUTOR_LINES, EXHIBIT_LINES, HIGHLIGHTS, WING_INTROS, WING_QUESTIONS } from "@/data/museum-tour";
import { angleDelta, collides } from "@/lib/town/movement";
import type { Point } from "@/lib/town/pathfinding";
import { findSight, type Interest, reachesSight, type Sight, SIGHTS } from "./interest";
import { EMPTY_FRAME, NAMES_WALL, OBSTACLES, PLAYER_RADIUS, PORTRAITS, ROOMS } from "./plan";
import { type RoomId, type Slot, slotPose, toWorld, viewingSpots, type ViewSpot } from "./space";

/** The best pieces of every room, everything there is, or one room. */
export type RouteId = "highlights" | "everything" | Release | "contributors";

export interface Question {
  ask: string;
  answers: { text: string; right: boolean; reply: string }[];
}

/** One place the guide takes you to. */
export interface Stop {
  room: RoomId;
  /** The exhibit it is about; null for a room's introduction and everything in the contributors' room. */
  exhibit: string | null;
  title: string;
  /** What the camera should frame: the piece, or the guide at a room's introduction. */
  at?: Interest;
  /** What the guide says there, one line at a time. */
  says: string[];
  /** Asked once everything is said. */
  question?: Question;
  /** Where the guide stands: beside what it is about, turned to you. */
  guide: ViewSpot;
  /** Where you stand, facing halfway between the guide and the piece. */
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

/** Where the two of you stand at a stop. */
type Places = Pick<Stop, "guide" | "you">;

/** A piece's footprint seen from its front: half its width, half its depth, and unit vectors along and out of it. */
interface Front {
  centre: Point;
  half: number;
  deep: number;
  along: Point;
  out: Point;
}

const GUIDE: Interest = { kind: "person", id: "jules" };
/** How far the guide may be from the edge of a piece, in metres. */
const GUIDE_NEAR = 0.7;
const GUIDE_FAR = 1.6;
/** How far to the side of a piece the guide keeps, so its body isn't in front of it. */
const GUIDE_ASIDE = 0.4;
/** Closer than this in front of another piece, the guide would be in its way. */
const IN_THE_WAY = 2;
/** You stand at least this far from the front of a piece, and from the guide. */
const YOU_NEAR = 2;
const YOU_FAR = 3.8;
const TALKING_DISTANCE = 1.5;
/** Turning your head this much further, in radians, is worth standing a metre closer to the guide. */
const CLOSER = 0.2;
/** Room to spare around a spot, so the walk grid has a free cell at it. */
const CLEARANCE = PLAYER_RADIUS + 0.3;
const GUIDE_STEP = 0.1;
const YOU_STEP = 0.4;
/** How many portraits hang on the end wall of the contributors' room. */
const PODIUM = 3;
/** A room's introduction, in metres in from its door and right of its middle. */
const INTRO = { guide: { u: 2.8, v: -1.2 }, you: { u: 1.1, v: 0.4 } };

/** A tour along `route`, about to set off for its first stop. */
export function startTour(route: RouteId): Tour {
  return { route, stops: stopsOf(route), stop: 0, phase: "walking", line: 0, answer: null };
}

/** The tour after `event`; null once it is over. An event that makes no sense right now leaves it as it is. */
export function continueTour(tour: Tour, event: TourEvent): Tour | null {
  const { says, question } = tour.stops[tour.stop];
  switch (event.type) {
    case "arrived":
      return tour.phase === "walking" ? { ...tour, phase: event.together ? "talking" : "waiting" } : tour;
    case "joined":
      return tour.phase === "waiting" ? { ...tour, phase: "talking" } : tour;
    case "next":
      if (tour.phase === "answered") return nextStop(tour);
      if (tour.phase !== "talking") return tour;
      if (tour.line < says.length - 1) return { ...tour, line: tour.line + 1 };
      return question ? { ...tour, phase: "asking" } : nextStop(tour);
    case "answer":
      return tour.phase === "asking" && question?.answers[event.index]
        ? { ...tour, phase: "answered", answer: event.index }
        : tour;
    case "skip":
      return nextStop(tour);
  }
}

/** On the way to the next stop, or null after the last. */
function nextStop(tour: Tour): Tour | null {
  if (tour.stop === tour.stops.length - 1) return null;
  return { ...tour, stop: tour.stop + 1, phase: "walking", line: 0, answer: null };
}

/** The stops of a route, with its welcome and goodbye. */
function stopsOf(route: RouteId): Stop[] {
  if (route === "highlights" || route === "everything") {
    const pick = route === "highlights" ? (release: Release) => HIGHLIGHTS[release] : piecesOf;
    const stops = RELEASES.flatMap((release) => wingStops(release, pick(release)));
    return framedBy([...stops, ...contributorStops()], [GUIDE_LINES.welcome], GUIDE_LINES.goodbye);
  }
  const stops = route === "contributors" ? contributorStops() : wingStops(route, piecesOf(route));
  return framedBy(stops, [], GUIDE_LINES.roomGoodbye);
}

/** The stops with `welcome` said before the first line and `goodbye` after the last. */
function framedBy(stops: Stop[], welcome: string[], goodbye: string): Stop[] {
  return stops.map((stop, index) => ({
    ...stop,
    says: [...(index === 0 ? welcome : []), ...stop.says, ...(index === stops.length - 1 ? [goodbye] : [])],
  }));
}

/** A wing's exhibits in the order you come past them, from its archway to its end wall. */
function piecesOf(release: Release): string[] {
  const { door, axis } = ROOMS[release];
  return SIGHTS.filter((sight) => sight.room === release)
    .map(({ interest, centre }) => ({ id: interest.id, into: (centre.x - door.x) * axis.x + (centre.z - door.z) * axis.z }))
    .sort((a, b) => a.into - b.into)
    .map(({ id }) => id);
}

/** A wing's introduction, then a stop at each of `ids`. */
function wingStops(release: Release, ids: string[]): Stop[] {
  const name = WINGS.find((wing) => wing.release === release)?.name ?? "";
  return [introStop(release, name.split(":")[0], WING_INTROS[release]), ...ids.map(exhibitStop)];
}

/** The contributors' room: its introduction, the end wall's portraits, the wall of names and the empty frame. */
function contributorStops(): Stop[] {
  const podium = PORTRAITS.slice(0, PODIUM);
  const width = 2 * Math.max(...podium.map(({ v = 0, size }) => Math.abs(v) + size[0] / 2));
  const others = [...PORTRAITS.slice(PODIUM), NAMES_WALL, EMPTY_FRAME];
  const stopAt = (title: string, at: Interest, slot: Slot, says: string[]): Stop => ({
    room: slot.room,
    exhibit: null,
    title,
    at,
    says,
    ...placesAt(hungSight(at, slot), others.filter((other) => other !== slot).map((other) => hungSight(at, other))),
  });
  return [
    introStop("contributors", "The contributors' room", CONTRIBUTOR_LINES.intro),
    stopAt(
      "The top three",
      { kind: "portrait", id: contributors.framed[0].login },
      { ...podium[0], size: [width, podium[0].size[1]] },
      CONTRIBUTOR_LINES.podium,
    ),
    stopAt("The wall of names", { kind: "display", id: "names" }, NAMES_WALL, CONTRIBUTOR_LINES.names),
    stopAt("The empty frame", { kind: "display", id: "empty-frame" }, EMPTY_FRAME, CONTRIBUTOR_LINES.emptyFrame),
  ];
}

/** Something that hangs on a wall as a sight. */
function hungSight(interest: Interest, slot: Slot): Sight {
  const pose = slotPose(ROOMS[slot.room], slot);
  const [w, h] = slot.size;
  const facesX = Math.abs(pose.normal.x) > Math.abs(pose.normal.z);
  return {
    interest,
    room: slot.room,
    centre: { x: pose.x, y: pose.y, z: pose.z },
    size: { w, h, d: 0 },
    normal: pose.normal,
    rect: { x: pose.x, z: pose.z, w: facesX ? 0 : w, d: facesX ? w : 0 },
    spots: viewingSpots(ROOMS[slot.room], slot),
  };
}

/** The stop just inside a room's archway. */
function introStop(room: RoomId, title: string, says: string[]): Stop {
  const guide = toWorld(ROOMS[room], INTRO.guide.u, INTRO.guide.v);
  const you = toWorld(ROOMS[room], INTRO.you.u, INTRO.you.v);
  return {
    room,
    exhibit: null,
    title,
    at: GUIDE,
    says,
    guide: { ...guide, facing: heading(guide, you) },
    you: { ...you, facing: heading(you, guide) },
  };
}

/** The stop at an exhibit. */
function exhibitStop(id: string): Stop {
  const exhibit = findExhibit(id);
  const at: Interest = { kind: "exhibit", id };
  const sight = findSight(at);
  if (!exhibit || !sight) throw new Error(`The tour can't stop at "${id}": it isn't in the museum`);
  const question = Object.values(WING_QUESTIONS).find((candidate) => candidate.at === id);
  return { room: sight.room, exhibit: id, title: exhibit.title, at, says: EXHIBIT_LINES[id], question, ...placesAt(sight, SIGHTS.filter((other) => other !== sight)) };
}

/**
 * Where to stand at a piece: of all free spots beside it for the guide and before its middle for you, the pair close
 * together with the smallest turn of your head from the guide to the piece's far edge. The guide keeps out of the way of `others`.
 */
function placesAt(sight: Sight, others: Sight[]): Places {
  const front = frontOf(sight);
  const neighbours = others.filter((other) => other.room === sight.room).map(frontOf);
  const free = (at: Point) => !collides(at.x, at.z, CLEARANCE, OBSTACLES);
  const spots = steps(-front.half / 2, front.half / 2, YOU_STEP)
    .flatMap((across) => steps(YOU_NEAR, YOU_FAR, YOU_STEP).map((away) => inFrontOf(front, across, away)))
    .filter((at) => reachesSight(at, sight) && free(at));

  let best: Places | null = null;
  let bestScore = Infinity;
  for (const side of [-1, 1]) {
    const farEdge = inFrontOf(front, -side * front.half, 0);
    for (const aside of steps(GUIDE_ASIDE, GUIDE_FAR, GUIDE_STEP)) {
      for (const away of steps(0, GUIDE_FAR, GUIDE_STEP)) {
        const distance = Math.hypot(aside, away);
        const guide = inFrontOf(front, side * (front.half + aside), away);
        if (distance < GUIDE_NEAR || distance > GUIDE_FAR || !free(guide) || neighbours.some((other) => isInTheWay(guide, other))) continue;
        for (const you of spots) {
          const apart = Math.hypot(guide.x - you.x, guide.z - you.z);
          const score = Math.abs(angleDelta(heading(you, guide), heading(you, farEdge))) + apart * CLOSER;
          if (apart < TALKING_DISTANCE || score >= bestScore) continue;
          bestScore = score;
          best = { guide: { ...guide, facing: heading(guide, you) }, you: { ...you, facing: between(you, guide, front.centre) } };
        }
      }
    }
  }
  if (!best) throw new Error(`The guide has nowhere to stand at "${sight.interest.id}"`);
  return best;
}

/** A sight's front. What you can walk around is seen from the side its room's door is on. */
function frontOf({ room, normal, rect }: Sight): Front {
  const { axis } = ROOMS[room];
  const out = normal ?? { x: -axis.x, z: -axis.z };
  const facesX = Math.abs(out.x) > Math.abs(out.z);
  return {
    centre: rect,
    half: (facesX ? rect.d : rect.w) / 2,
    deep: (facesX ? rect.w : rect.d) / 2,
    along: { x: -out.z, z: out.x },
    out,
  };
}

/** The point `across` metres from the middle of a front and `away` metres out of it. */
function inFrontOf({ centre, deep, along, out }: Front, across: number, away: number): Point {
  return {
    x: centre.x + along.x * across + out.x * (deep + away),
    z: centre.z + along.z * across + out.z * (deep + away),
  };
}

/** Whether someone at `at` stands between a piece and the people looking at it. */
function isInTheWay(at: Point, { centre, half, deep, along, out }: Front): boolean {
  const dx = at.x - centre.x;
  const dz = at.z - centre.z;
  const away = dx * out.x + dz * out.z - deep;
  return Math.abs(dx * along.x + dz * along.z) < half && away > 0 && away < IN_THE_WAY;
}

/** The numbers from `from` up to `to`, `step` apart. */
function steps(from: number, to: number, step: number): number[] {
  return Array.from({ length: Math.floor((to - from) / step + 1e-6) + 1 }, (_, index) => from + index * step);
}

/** The heading at `from` that faces `to`. */
function heading(from: Point, to: Point): number {
  return Math.atan2(to.x - from.x, to.z - from.z);
}

/** The heading at `from` halfway between `a` and `b`. */
function between(from: Point, a: Point, b: Point): number {
  const facing = heading(from, a);
  return facing + angleDelta(facing, heading(from, b)) / 2;
}
