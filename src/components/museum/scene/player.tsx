"use client";

import { useFrame } from "@react-three/fiber";
import { useRef } from "react";
import type { FigureMotion } from "@/components/town/kit/figure";
import { BODY_RADIUS } from "@/lib/museum/crowd";
import { findSight, type Interest, sameInterest, withinReach } from "@/lib/museum/interest";
import { BOUNDS, OBSTACLES, PLAYER_RADIUS, ROOMS } from "@/lib/museum/plan";
import { route } from "@/lib/museum/route";
import { moveDirection, roomAt } from "@/lib/museum/space";
import { type Body, push, steer } from "@/lib/museum/steer";
import { followPath, type Move, stepWalker } from "@/lib/museum/walker";
import { angleDelta, slide } from "@/lib/town/movement";
import type { Point } from "@/lib/town/pathfinding";
import { type MuseumControls, useMuseum, type Walk } from "../museum-context";
import { inTheWay } from "../people/in-the-way";
import { BlobShadow, footDown, usePerson } from "../people/person";
import { MANIFEST } from "../render/manifest";

const AVATAR = "Male_Adult_07";
const CLIPS = MANIFEST.people.clips[MANIFEST.people.avatars[AVATAR].gender].clips;
/** A brisk walk and a light jog, at the speeds their clips cover, so the feet don't slide. */
const GAITS = { walk: "walk_fast", jog: "jog" } as const;
const WALK_SPEED = CLIPS[GAITS.walk].speedMps!;
const JOG_SPEED = CLIPS[GAITS.jog].speedMps!;
/** Metres per second squared, to get up to pace. */
const ACCELERATION = 6;
/** Below this pace, in metres per second, you stand. */
const STANDING = 0.15;
/** How far a gait clip may speed up or slow down to match the pace while it changes. */
const TIME_SCALE: [number, number] = [0.5, 1.25];
/** A tapped walk longer than this, in metres, is jogged, until this close to its end. */
const JOG_FROM = 8;
const JOG_UNTIL = 2.5;
const MAX_FRAME = 0.05;
const HEAD_HEIGHT = 1.45;
/** With the camera this close to your head, you would only see the inside of it. */
const HIDE_WITHIN = 1;
const STILL: Move = { x: 0, z: 0, step: 0 };
/** How quickly you turn to what you use, and fade out of the camera's way. */
const TURN_RATE = 6;
const FADE_RATE = 8;
/** How often what is within reach is looked up, in seconds. */
const REACH_EVERY = 0.1;
/** A walk that doesn't get this much nearer to its end, in metres, in this many seconds is held up: someone is in the way. */
const GETTING_ON = 0.4;
const HELD_UP = 0.6;
/** How often a walk looks for another way around people before it ends where you are. */
const DETOURS = 3;
/** How loud your footsteps are. */
const FOOTSTEPS: Record<string, number> = { walk_fast: 0.6, jog: 1 };

const KEY_FORWARD = ["arrowup", "w", "z"];
const KEY_BACK = ["arrowdown", "s"];
const KEY_LEFT = ["arrowleft", "a", "q"];
const KEY_RIGHT = ["arrowright", "d"];
const KEY_JOG = ["shift"];

interface PlayerProps {
  /** Phone-size avatar textures. */
  small: boolean;
  softHair: boolean;
}

/**
 * You: walk with the arrow keys, WASD or ZQSD relative to the camera, or tap the floor. Shift, or a tap far away,
 * breaks into a light jog. You stand still while you look at something up close or talk, and never walk through people.
 */
export function Player({ small, softHair }: PlayerProps) {
  const museum = useMuseum();
  const person = usePerson(AVATAR, { sets: ["core"], small, softHair });
  const motion = useRef<FigureMotion>({ phase: 0, speed: 0 });
  const speed = useRef(0);
  // The walk being followed, whether it is long enough to jog, where you were and how far it had to go when it last got
  // on, how long ago that was, and its detours.
  const followed = useRef({ walk: null as Walk | null, jog: false, at: { x: 0, z: 0 }, left: 0, since: 0, detours: 0 });
  const sinceReach = useRef(0);
  const offered = useRef<Interest | null>(null);
  const foot = useRef(0);

  useFrame(({ camera }, rawDelta) => {
    const delta = Math.min(rawDelta, MAX_FRAME);
    const player = museum.player.current;
    const keys = museum.keys.current;
    const frozen = museum.focus !== null;
    const forward = frozen ? 0 : held(keys, KEY_FORWARD) - held(keys, KEY_BACK);
    const right = frozen ? 0 : held(keys, KEY_RIGHT) - held(keys, KEY_LEFT);
    if (forward || right) museum.go(null);
    const going = museum.walk.current;
    const follow = followed.current;
    if (going !== follow.walk) {
      const left = going ? pathLength(player, going.path) : 0;
      Object.assign(follow, { walk: going, jog: left > JOG_FROM && !going?.unhurried, at: { x: player.x, z: player.z }, left, since: 0, detours: 0 });
    }

    const jog = held(keys, KEY_JOG) === 1 || (follow.jog && going !== null && pathLength(player, going.path) > JOG_UNTIL);
    const moving = Boolean(forward || right || going);
    const pace = moving ? (jog ? JOG_SPEED : WALK_SPEED) : 0;
    speed.current = pace === 0 ? 0 : approach(speed.current, pace, ACCELERATION * delta);
    const maxStep = speed.current * delta;

    const you = { x: player.x, z: player.z, radius: BODY_RADIUS };
    const others = bodies(museum);
    let move = STILL;
    if (forward || right) move = { ...moveDirection(museum.yaw.current, forward, right), step: maxStep };
    else if (going) move = steer(you, followPath(player, going.path, maxStep), others);

    const { x, z } = player;
    const step = stepWalker(player, motion.current, move, PLAYER_RADIUS, OBSTACLES, BOUNDS, delta);
    const aside = push({ ...you, x: player.x, z: player.z }, others);
    Object.assign(player, slide(player.x, player.z, aside.x, aside.z, PLAYER_RADIUS, OBSTACLES, BOUNDS));
    if (going) {
      const end = going.path[going.path.length - 1];
      const left = pathLength(player, going.path);
      follow.since += delta;
      if (left < follow.left - GETTING_ON) Object.assign(follow, { at: { x: player.x, z: player.z }, left, since: 0 });
      if (end && follow.since > HELD_UP && follow.detours < DETOURS) {
        const detour = route(follow.at, end, others);
        // A step back first: you may be wedged in between them and a wall. With no way around, they may still walk on.
        if (detour.length > 0) going.path = [follow.at, ...detour];
        Object.assign(follow, { left: pathLength(player, going.path), since: 0, detours: follow.detours + 1 });
      }
      if (going.path.length === 0 || follow.since > HELD_UP) {
        museum.walk.current = null;
        going.then?.();
      }
    }
    museum.sound.listen({ x: player.x, y: HEAD_HEIGHT, z: player.z }, museum.yaw.current, museum.roomNow.current);
    player.vx = (player.x - x) / delta;
    player.vz = (player.z - z) / delta;
    museum.roomNow.current = roomAt(ROOMS, player.x, player.z, museum.roomNow.current);
    const facing = facingOf(museum);
    if (facing !== null) player.heading += angleDelta(player.heading, facing) * Math.min(1, TURN_RATE * delta);
    const gait = animate(person, step.travelled / delta);
    if (gait) {
      const down = footDown(gait);
      if (down !== foot.current) museum.sound.footstep(player, FOOTSTEPS[gait.getClip().name]);
      foot.current = down;
    }

    const { root } = person;
    root.position.set(player.x, 0, player.z);
    root.rotation.y = player.heading;
    const { position } = camera;
    const inside = Math.hypot(position.x - player.x, position.y - HEAD_HEIGHT, position.z - player.z) < HIDE_WITHIN;
    const shown = museum.focus?.kind !== "talk" && inTheWay(museum.sightline.current, player) ? 0 : 1;
    person.fade.value = inside ? 0 : approach(person.fade.value, shown, FADE_RATE * delta);
    root.visible = person.fade.value > 0;

    sinceReach.current += delta;
    if (sinceReach.current < REACH_EVERY) return;
    sinceReach.current = 0;
    const nearby = frozen ? null : withinReach(player, museum.yaw.current, museum.roomNow.current, museum.people.current.values(), offered.current);
    if (nearby === offered.current || sameInterest(nearby, offered.current)) return;
    offered.current = nearby;
    museum.onNearby(nearby);
  });

  return (
    <primitive object={person.root}>
      <BlobShadow />
    </primitive>
  );
}

/** Plays the clip that fits how fast you actually covered ground, sped up or slowed to match it. Returns the gait, if you walk. */
function animate(person: ReturnType<typeof usePerson>, pace: number) {
  if (pace < STANDING) {
    person.play("idle");
    return null;
  }
  const gait = pace > (WALK_SPEED + JOG_SPEED) / 2 ? GAITS.jog : GAITS.walk;
  const action = person.play(gait, { sync: true });
  action.timeScale = Math.min(TIME_SCALE[1], Math.max(TIME_SCALE[0], pace / CLIPS[gait].speedMps!));
  return action;
}

/** The heading toward what the museum's focus is on, or null when there is nothing to turn to. */
function facingOf({ focus, crowd, player }: MuseumControls): number | null {
  if (focus?.kind === "tour") return focus.stop.you.facing;
  const at = focus?.kind === "talk" ? crowd.actor(focus.id) : focus?.kind === "look" ? findSight(focus.at)?.centre : null;
  return at ? Math.atan2(at.x - player.current.x, at.z - player.current.z) : null;
}

/** Everyone else, as circles to keep clear of. */
function bodies({ people }: MuseumControls): Body[] {
  return Array.from(people.current.values(), ({ x, z }) => ({ x, z, radius: BODY_RADIUS }));
}

/** Metres from `from` along every waypoint of `path`. */
function pathLength(from: Point, path: Point[]): number {
  let length = 0;
  let last = from;
  for (const point of path) {
    length += Math.hypot(point.x - last.x, point.z - last.z);
    last = point;
  }
  return length;
}

/** `value` moved toward `goal` by at most `step`. */
function approach(value: number, goal: number, step: number): number {
  return value < goal ? Math.min(goal, value + step) : Math.max(goal, value - step);
}

/** 1 when any of `names` is held, else 0. */
function held(keys: Set<string>, names: string[]) {
  return names.some((name) => keys.has(name)) ? 1 : 0;
}
