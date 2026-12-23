import type { FigureMotion } from "@/components/town/kit/figure";
import { EXHIBITS, MONA_LISA_ID } from "@/data/museum";
import type { CastMember, Role } from "@/data/museum-cast";
import { angleDelta, collides, slide } from "@/lib/town/movement";
import type { Point } from "@/lib/town/pathfinding";
import { type Interest, type Presence, sameInterest, type Sight, SIGHTS } from "./interest";
import { BENCHES, BOUNDS, BUST_PLINTH, GUIDE_HOME, OBSTACLES, ROOMS } from "./plan";
import { route } from "./route";
import { type RoomId, roomAt, toWorld, type ViewSpot } from "./space";
import { type Body, push, steer } from "./steer";
import { followPath, stepWalker } from "./walker";

/** What the crowd needs to know of a clip: how long it takes in seconds, and how fast it walks. */
export interface ClipFacts {
  duration: number;
  speedMps: number | null;
}

/** Someone in the museum, as the scene draws them. */
export interface Actor extends Presence {
  member: CastMember;
  /** The clip their body is in. */
  clip: string;
  /** How fast they cover ground, in metres per second. */
  pace: number;
}

/** Everyone in the museum but you, going about their visit. */
export interface Crowd {
  readonly actors: Actor[];
  /** Sends the visitors home, all but the first `visitors`. */
  admit(visitors: number): void;
  /** The one with that id. Throws for someone who isn't in the museum. */
  actor(id: string): Actor;
  /** Moves everyone on by `delta` seconds. They keep clear of you and of each other. */
  step(delta: number, you: Point): void;
  /** Stops someone where they are, turned to you, until there has been a `release` for every `hold`. */
  hold(id: string): void;
  release(id: string): void;
  /** Plays a clip once for someone who is held or sent somewhere. Seated people stay as they are. */
  act(id: string, clip: string): void;
  /** Sends someone to a spot, to stay there; null gives them back their own time. */
  send(id: string, spot: ViewSpot | null): void;
  /** Whether someone who was sent somewhere is there. */
  arrived(id: string): boolean;
}

/** How much room a person takes up: the radius of a circle on the floor, in metres. */
export const BODY_RADIUS = 0.3;

/** A spot for one person, and how it draws them. */
interface Place {
  spot: ViewSpot;
  room: RoomId;
  /** What there is to see from it. */
  sees: Interest | null;
  seat: boolean;
  pull: number;
  /** Shortest and longest stay, in seconds. */
  stay: [number, number];
}

interface Chat {
  other: Mind;
  until: number;
  talks: boolean;
}

/** What someone is up to. */
interface Mind {
  actor: Actor;
  clips: Record<string, ClipFacts>;
  motion: FigureMotion;
  doing: "walking" | "standing" | "sitting-down" | "seated" | "standing-up";
  place: Place;
  path: Point[];
  gait: string;
  /** When they have seen enough, and when their body moves on to its next clip. */
  until: number;
  clipUntil: number;
  /** When they started what they are doing, and where they were then: a walk that gets nowhere is given up. */
  since: number;
  from: Point;
  /** How often they are held: by you, by the tour or by both. */
  held: number;
  sent: boolean;
  chat: Chat | null;
  /** The ids of what they saw last, so they don't go straight back. */
  recent: string[];
  /** Where staff go round, by turns. */
  rounds: Place[];
}

const POSES = ["idle", "idle_b", "idle_c"];
const LOOKING = ["look_around", "think", "take_picture", "phone"];
const LOOKING_WITH_HEADPHONES = ["look_around", "think", "headphones"];
const TALKING = ["talk", "talk_relaxed", "talk_happy", "present"];
/** Chance that someone does something after standing a while, and that two people at the same piece start to talk. */
const BUSY = 0.6;
const CHATTY = 0.5;
/** Two people beside a wide print or next to each other at a centrepiece are this near, in metres. */
const CHAT_WITHIN = 3.7;
const CHAT_SECONDS: [number, number] = [10, 20];
/** Further than this they walk, closer they stroll, in metres. */
const WALK_FROM = 6;
/** How far away a piece may be before it draws half as many people, in metres. */
const HALF_PULL = 9;
const REMEMBERED = 5;
/** Someone who hasn't come this far, in metres, in this many seconds, gives up on where they were going. */
const GETTING_ON = 0.5;
const GIVE_UP = 2;
const TURN_RATE = 4;
const PACE_EASE = 8;
/** After you leave them they stay at least this long. */
const LINGER = 3;
/** People keep to the sides of a piece, so the middle stays free for you, and this far from it. */
const WALL_SPREAD = 1.35;
/**
 * Two seats a bench, `aside` its middle and `back` from it. People walk up to `front`. The clips sit down from `reach`
 * in front of the seat, and get up to `rise` in front of it.
 */
const SEAT = { aside: 0.52, back: 0.06, reach: 0.46, rise: 0.42, front: 0.78 };
/** The part of sitting down in which they shuffle back to the bench. */
const SHUFFLE = 0.4;

const STAY = { painting: [9, 20], piece: [12, 26], star: [15, 35], seat: [35, 80], post: [20, 45] } satisfies Record<string, [number, number]>;
const PULL = { painting: 1, sculpture: 2, centerpiece: 3, "mona-lisa": 6, portrait: 0.4, names: 1.5, skyline: 2, "empty-frame": 0.5 };
/** Portraits that hang higher than this, in metres, are over the heads of the people looking at those below. */
const LOW = 3;
const SEAT_PULL = 0.7;
/** The marble bust in the hall: how many can stand around it, how far from its middle, and how it draws them. */
const BUST = { spots: 6, away: 2.1, pull: 1.2 };

/** Where the guard keeps an eye on things, as (room, metres in, metres right of the middle, heading in the room's frame). */
const GUARD_POSTS: [RoomId, number, number, number][] = [
  ["2.11", 18.2, 4.6, -2.4],
  ["2.10", 3.2, -4.6, 0.5],
  ["2.9", 3.2, 4.6, -0.5],
  ["2.8", 3.2, -5.4, 0.5],
];

/** The curator stands by the skyline in the contributors' room, facing whoever comes in: metres in and right of the middle. */
const CURATOR_POST = { u: 4.4, v: -1.9 };

/** A crowd of `people`, already spread out over the museum. The same `seed` gives the same crowd. */
export function createCrowd(people: { member: CastMember; clips: Record<string, ClipFacts> }[], seed = 1): Crowd {
  const random = randomFrom(seed);
  const places = visitorPlaces();
  const minds: Mind[] = [];
  let now = 0;

  const between = ([from, to]: [number, number]) => from + (to - from) * random();
  const oneOf = <T>(items: T[]) => items[Math.floor(random() * items.length)];
  const taken = (place: Place) => minds.some((mind) => mind.place === place);
  const visitorsIn = (room: RoomId) => minds.filter(({ place, actor }) => place.room === room && actor.member.role === "visitor").length;
  /** One of `free` in the room with the fewest visitors. */
  const emptiest = (free: Place[]) => {
    const fewest = Math.min(...free.map((place) => visitorsIn(place.room)));
    return oneOf(free.filter((place) => visitorsIn(place.room) === fewest));
  };
  const find = (id: string) => {
    const mind = minds.find((candidate) => candidate.actor.id === id);
    if (!mind) throw new Error(`Nobody called "${id}" is in the museum today`);
    return mind;
  };

  /** Puts them in a clip; null picks one that fits standing around, never two busy ones in a row. */
  function pose(mind: Mind, clip: string | null) {
    const busy = !POSES.includes(mind.actor.clip);
    const looking = mind.actor.member.wears === "headphones" ? LOOKING_WITH_HEADPHONES : LOOKING;
    mind.actor.clip = clip ?? (!busy && !mind.sent && mind.actor.member.role === "visitor" && random() < BUSY ? oneOf(looking) : oneOf(POSES));
    mind.clipUntil = now + mind.clips[mind.actor.clip].duration;
  }

  /** Starts something new, here and now. */
  function begin(mind: Mind, doing: Mind["doing"]) {
    mind.doing = doing;
    mind.since = now;
    mind.from = { x: mind.actor.x, z: mind.actor.z };
  }

  function stand(mind: Mind) {
    begin(mind, "standing");
    mind.until = now + between(mind.place.stay);
    const { sees } = mind.place;
    mind.actor.at = sees?.kind === "exhibit" ? sees.id : null;
    pose(mind, "idle");
    if (sees) mind.recent = [sees.id, ...mind.recent].slice(0, REMEMBERED);
    startChat(mind);
  }

  /** Two visitors at the same piece may start to talk about it. */
  function startChat(mind: Mind) {
    if (mind.actor.member.role !== "visitor" || random() > CHATTY) return;
    const other = minds.find(
      (candidate) =>
        candidate !== mind && candidate.doing === "standing" && !candidate.held && !candidate.sent && !candidate.chat &&
        candidate.actor.member.role === "visitor" && sameInterest(candidate.place.sees, mind.place.sees) &&
        apart(candidate.actor, mind.actor) < CHAT_WITHIN,
    );
    if (!other) return;
    const until = now + between(CHAT_SECONDS);
    mind.chat = { other, until, talks: true };
    other.chat = { other: mind, until, talks: false };
    for (const one of [mind, other]) {
      one.until = Math.max(one.until, until + LINGER);
      pose(one, one.chat!.talks ? oneOf(TALKING) : "listen");
    }
  }

  function endChat(mind: Mind) {
    const other = mind.chat?.other;
    mind.chat = null;
    if (!other?.chat) return;
    other.chat = null;
    if (!other.held) pose(other, "idle");
  }

  /** Sets off for `place`. */
  function goTo(mind: Mind, place: Place) {
    endChat(mind);
    mind.place = place;
    mind.actor.at = null;
    if (mind.doing !== "seated") {
      setOff(mind);
      return;
    }
    begin(mind, "standing-up");
    mind.actor.clip = "stand_up";
  }

  function setOff(mind: Mind) {
    const { spot, seat } = mind.place;
    const to = seat ? along(spot, SEAT.front) : spot;
    // The route may end a little short of a tight spot: the last steps go straight there.
    mind.path = [...route(mind.actor, to), to];
    mind.gait = mind.sent ? "walk_fast" : lengthOf(mind.actor, mind.path) > WALK_FROM ? "walk" : "stroll";
    mind.actor.clip = mind.gait;
    begin(mind, "walking");
  }

  /** The next place for someone: staff do their rounds, visitors go where the art and their feet lead them. */
  function nextPlace(mind: Mind): Place {
    if (mind.rounds.length > 0) return mind.rounds[(mind.rounds.indexOf(mind.place) + 1) % mind.rounds.length];
    const free = places.filter((place) => !taken(place) && !(place.sees && mind.recent.includes(place.sees.id)));
    const pulls = free.map((place) => {
      const inRoom = minds.filter((other) => other !== mind && other.place.room === place.room).length;
      const atPiece = minds.filter((other) => other !== mind && place.sees && sameInterest(other.place.sees, place.sees)).length;
      return (place.pull * 2 ** (-apart(mind.actor, place.spot) / HALF_PULL)) / (1 + inRoom) / (1 + atPiece);
    });
    let left = random() * pulls.reduce((sum, pull) => sum + pull, 0);
    return free[pulls.findIndex((pull) => (left -= pull) <= 0)] ?? free[0];
  }

  function walk(mind: Mind, delta: number, others: Body[]) {
    const { actor } = mind;
    const body = { x: actor.x, z: actor.z, radius: BODY_RADIUS };
    const step = (mind.clips[mind.gait].speedMps ?? 0) * delta;
    const move = steer(body, followPath(actor, mind.path, step), others);
    // Someone who just got up stands against the bench: nothing stops them until they are clear of it.
    const solids = collides(actor.x, actor.z, BODY_RADIUS, OBSTACLES) ? [] : OBSTACLES;
    const { travelled } = stepWalker(actor, mind.motion, move, BODY_RADIUS, solids, BOUNDS, delta);
    const aside = push({ ...body, x: actor.x, z: actor.z }, others);
    Object.assign(actor, slide(actor.x, actor.z, aside.x, aside.z, BODY_RADIUS, solids, BOUNDS));
    actor.pace += (travelled / delta - actor.pace) * Math.min(1, PACE_EASE * delta);
    actor.clip = mind.gait;
    if (mind.path.length === 0) {
      if (mind.place.seat) sitDown(mind);
      else stand(mind);
      return;
    }
    if (apart(mind.from, actor) > GETTING_ON) begin(mind, "walking");
    if (now - mind.since < GIVE_UP) return;
    // Someone who was sent somewhere tries again; the others find something else to see.
    if (mind.sent) setOff(mind);
    else goTo(mind, nextPlace(mind));
  }

  function sitDown(mind: Mind) {
    begin(mind, "sitting-down");
    mind.actor.pace = 0;
    mind.actor.clip = "sit_down";
  }

  /** Turns round and shuffles back to the bench while the clip lowers the hips onto it. */
  function settle(mind: Mind, delta: number) {
    const { actor, from } = mind;
    const seat = mind.place.spot;
    const done = (now - mind.since) / mind.clips.sit_down.duration;
    const feet = along(seat, SEAT.reach);
    const share = smooth(done / SHUFFLE);
    face(mind, seat.facing, delta);
    Object.assign(actor, { x: from.x + (feet.x - from.x) * share, z: from.z + (feet.z - from.z) * share });
    if (done < 1) return;
    // The clip ends with the hips behind the feet; the sitting clip has them where the person is.
    Object.assign(actor, { x: seat.x, z: seat.z, heading: seat.facing, clip: "sit", seated: true });
    begin(mind, "seated");
    mind.until = now + between(mind.place.stay);
  }

  /** Gets up from the bench and, once on their feet, sets off. */
  function rise(mind: Mind) {
    const { actor } = mind;
    if (now - mind.since < mind.clips.stand_up.duration) return;
    Object.assign(actor, along({ x: actor.x, z: actor.z, facing: actor.heading }, SEAT.rise), { seated: false });
    setOff(mind);
  }

  function face(mind: Mind, heading: number, delta: number) {
    mind.actor.heading += angleDelta(mind.actor.heading, heading) * Math.min(1, TURN_RATE * delta);
  }

  for (const { member, clips } of people) {
    const rounds = roundsOf(member.role);
    const start = rounds[0] ?? emptiest(places.filter((place) => !taken(place) && !place.seat));
    const mind: Mind = {
      actor: { id: member.id, member, x: start.spot.x, z: start.spot.z, heading: start.spot.facing, room: start.room, at: null, clip: "idle", pace: 0, seated: false },
      clips,
      motion: { phase: 0, speed: 0 },
      doing: "standing",
      place: start,
      path: [],
      gait: "walk",
      until: 0,
      clipUntil: 0,
      since: 0,
      from: { x: start.spot.x, z: start.spot.z },
      held: 0,
      sent: false,
      chat: null,
      recent: [],
      rounds,
    };
    minds.push(mind);
    stand(mind);
    // Everyone is somewhere in the middle of their stay when the doors open.
    mind.until = now + (mind.until - now) * random();
  }

  return {
    get actors() {
      return minds.map((mind) => mind.actor);
    },
    admit(visitors) {
      const guests = minds.filter(({ actor }) => actor.member.role === "visitor");
      for (const mind of guests.slice(visitors)) {
        endChat(mind);
        minds.splice(minds.indexOf(mind), 1);
      }
    },
    actor: (id) => find(id).actor,
    step(delta, you) {
      now += delta;
      const bodies = minds.map(({ actor }) => ({ x: actor.x, z: actor.z, radius: BODY_RADIUS }));
      minds.forEach((mind, index) => {
        const { actor } = mind;
        actor.room = roomAt(ROOMS, actor.x, actor.z, actor.room);
        if (mind.doing === "sitting-down") return settle(mind, delta);
        if (mind.doing === "standing-up") return rise(mind);
        if (mind.doing === "walking" && !mind.held) {
          walk(mind, delta, [...bodies.filter((_, other) => other !== index), { ...you, radius: BODY_RADIUS }]);
          bodies[index] = { x: actor.x, z: actor.z, radius: BODY_RADIUS };
          return;
        }
        actor.pace = 0;
        if (mind.doing === "seated") {
          if (!mind.held && now >= mind.until) goTo(mind, nextPlace(mind));
          return;
        }
        if (mind.held) {
          face(mind, headingTo(actor, you), delta);
          if (now >= mind.clipUntil) pose(mind, "listen");
          return;
        }
        if (mind.chat && now >= mind.chat.until) endChat(mind);
        face(mind, mind.chat ? headingTo(actor, mind.chat.other.actor) : mind.place.spot.facing, delta);
        if (now >= mind.clipUntil) {
          if (mind.chat) mind.chat.talks = !mind.chat.talks;
          pose(mind, mind.chat ? (mind.chat.talks ? oneOf(TALKING) : "listen") : null);
        }
        if (!mind.sent && now >= mind.until && mind.rounds.length !== 1) goTo(mind, nextPlace(mind));
      });
    },
    hold(id) {
      const mind = find(id);
      mind.held += 1;
      if (mind.held > 1) return;
      endChat(mind);
      if (mind.doing === "standing" || mind.doing === "walking") pose(mind, "listen");
    },
    release(id) {
      const mind = find(id);
      mind.held -= 1;
      if (mind.held > 0) return;
      mind.until = Math.max(mind.until, now + LINGER);
      if (mind.doing === "standing") pose(mind, "idle");
    },
    act(id, clip) {
      const mind = find(id);
      if (mind.doing === "standing" || (mind.doing === "walking" && mind.held)) pose(mind, clip);
    },
    send(id, spot) {
      const mind = find(id);
      mind.sent = spot !== null;
      goTo(mind, spot ? { spot, room: roomAt(ROOMS, spot.x, spot.z, "hall"), sees: null, seat: false, pull: 0, stay: STAY.post } : mind.rounds[0] ?? nextPlace(mind));
    },
    arrived(id) {
      const mind = find(id);
      return mind.sent && mind.doing === "standing";
    },
  };
}

/** Everywhere visitors go: beside the pieces and on the benches. */
function visitorPlaces(): Place[] {
  const places: Place[] = [];
  for (const sight of SIGHTS) {
    const { pull, stay } = drawOf(sight);
    for (const spot of pull > 0 ? visitorSpots(sight) : []) {
      if (collides(spot.x, spot.z, BODY_RADIUS, OBSTACLES)) continue;
      places.push({ spot, room: sight.room, sees: sight.interest, seat: false, pull, stay });
    }
  }
  for (let index = 0; index < BUST.spots; index += 1) {
    const facing = (index / BUST.spots) * Math.PI * 2;
    const spot = { x: BUST_PLINTH.x - Math.sin(facing) * BUST.away, z: BUST_PLINTH.z - Math.cos(facing) * BUST.away, facing };
    if (!collides(spot.x, spot.z, BODY_RADIUS, OBSTACLES)) places.push({ spot, room: "hall", sees: null, seat: false, pull: BUST.pull, stay: STAY.painting });
  }
  for (const bench of BENCHES) {
    for (const side of [-1, 1]) {
      const spot = {
        x: bench.x + Math.cos(bench.facing) * SEAT.aside * side - Math.sin(bench.facing) * SEAT.back,
        z: bench.z - Math.sin(bench.facing) * SEAT.aside * side - Math.cos(bench.facing) * SEAT.back,
        facing: bench.facing,
      };
      places.push({ spot, room: bench.room, sees: null, seat: true, pull: SEAT_PULL, stay: STAY.seat });
    }
  }
  return places;
}

/** How a sight draws people, and how long it keeps them. */
function drawOf({ interest, centre }: Sight): Pick<Place, "pull" | "stay"> {
  switch (interest.kind) {
    case "exhibit": {
      const { form } = EXHIBITS.find((exhibit) => exhibit.id === interest.id)!;
      const stay = interest.id === MONA_LISA_ID ? STAY.star : form === "painting" ? STAY.painting : STAY.piece;
      return { pull: PULL[form], stay };
    }
    case "portrait":
      return { pull: centre.y < LOW ? PULL.portrait : 0, stay: STAY.painting };
    case "display":
      return { pull: PULL[interest.id], stay: STAY.piece };
    case "person":
      return { pull: 0, stay: STAY.painting };
  }
}

/** Where people stand for a sight. Portraits hang too close together for more than one each. */
function visitorSpots({ interest, normal, size, spots }: Sight): ViewSpot[] {
  if (interest.kind === "portrait") return [spots[1]];
  return normal ? besideSpots(spots, size.w) : spots;
}

/** The outer viewing spots of wall art, moved apart for wide pieces, still turned to its middle. */
function besideSpots(spots: ViewSpot[], width: number): ViewSpot[] {
  const [left, middle, right] = spots;
  const spread = Math.max(1, Math.min(WALL_SPREAD, width / 2 / Math.hypot(left.x - middle.x, left.z - middle.z)));
  return [left, right].map((spot) => {
    const x = middle.x + (spot.x - middle.x) * spread;
    const z = middle.z + (spot.z - middle.z) * spread;
    return collides(x, z, BODY_RADIUS, OBSTACLES) ? spot : { x, z, facing: spot.facing };
  });
}

/** Where someone who works here goes round. Visitors have no rounds. */
function roundsOf(role: Role): Place[] {
  const post = (spot: ViewSpot, room: RoomId): Place => ({ spot, room, sees: null, seat: false, pull: 0, stay: STAY.post });
  switch (role) {
    case "guide":
      return [post({ x: GUIDE_HOME.x, z: GUIDE_HOME.z, facing: GUIDE_HOME.heading }, "hall")];
    case "guard":
      return GUARD_POSTS.map(([id, u, v, turn]) => {
        const { axis } = ROOMS[id];
        return post({ ...toWorld(ROOMS[id], u, v), facing: Math.atan2(axis.x, axis.z) - turn }, id);
      });
    case "curator": {
      const { door } = ROOMS.contributors;
      const at = toWorld(ROOMS.contributors, CURATOR_POST.u, CURATOR_POST.v);
      return [post({ ...at, facing: headingTo(at, door) }, "contributors")];
    }
    case "visitor":
      return [];
  }
}

function apart(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

function headingTo(from: Point, to: Point): number {
  return Math.atan2(to.x - from.x, to.z - from.z);
}

/** The point `distance` metres in front of a spot. */
function along(spot: ViewSpot, distance: number): Point {
  return { x: spot.x + Math.sin(spot.facing) * distance, z: spot.z + Math.cos(spot.facing) * distance };
}

function lengthOf(from: Point, path: Point[]): number {
  return path.reduce((length, point, index) => length + apart(index === 0 ? from : path[index - 1], point), 0);
}

/** 0 to 1 with soft ends. */
function smooth(value: number): number {
  const t = Math.min(1, Math.max(0, value));
  return t * t * (3 - 2 * t);
}

/** Random numbers from 0 to 1 that are the same for the same seed (mulberry32). */
function randomFrom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}
