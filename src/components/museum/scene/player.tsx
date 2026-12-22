"use client";

import { useFrame } from "@react-three/fiber";
import { useRef } from "react";
import type { FigureMotion } from "@/components/town/kit/figure";
import type { WalkTarget } from "@/components/town/town-context";
import { BOUNDS, OBSTACLES, PLAYER_RADIUS, ROOMS } from "@/lib/museum/plan";
import { moveDirection, roomAt } from "@/lib/museum/space";
import { followPath, type Move, stepWalker } from "@/lib/museum/walker";
import type { Point } from "@/lib/town/pathfinding";
import { useMuseum } from "../museum-context";
import { BlobShadow, usePerson } from "../people/person";
import { VISITOR_FOOTPRINTS } from "../people/visitors";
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
const SOLIDS = [...OBSTACLES, ...VISITOR_FOOTPRINTS];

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
 * breaks into a light jog.
 */
export function Player({ small, softHair }: PlayerProps) {
  const museum = useMuseum();
  const person = usePerson(AVATAR, { sets: ["core"], small, softHair });
  const motion = useRef<FigureMotion>({ phase: 0, speed: 0 });
  const speed = useRef(0);
  // The tapped walk being followed, and whether it is long enough to jog.
  const tapped = useRef<{ target: WalkTarget | null; jog: boolean }>({ target: null, jog: false });

  useFrame(({ camera }, rawDelta) => {
    const delta = Math.min(rawDelta, MAX_FRAME);
    const player = museum.player.current;
    const keys = museum.keys.current;
    const forward = held(keys, KEY_FORWARD) - held(keys, KEY_BACK);
    const right = held(keys, KEY_RIGHT) - held(keys, KEY_LEFT);
    if (forward || right) museum.target.current = null;
    const target = museum.target.current;
    if (target !== tapped.current.target) tapped.current = { target, jog: target !== null && pathLength(player, target.path) > JOG_FROM };

    const jog = held(keys, KEY_JOG) === 1 || (tapped.current.jog && target !== null && pathLength(player, target.path) > JOG_UNTIL);
    const moving = Boolean(forward || right || target);
    const pace = moving ? (jog ? JOG_SPEED : WALK_SPEED) : 0;
    speed.current = pace === 0 ? 0 : approach(speed.current, pace, ACCELERATION * delta);
    const maxStep = speed.current * delta;

    let move = STILL;
    if (forward || right) move = { ...moveDirection(museum.yaw.current, forward, right), step: maxStep };
    else if (target) move = followPath(player, target.path, maxStep);

    const { x, z } = player;
    const walk = stepWalker(player, motion.current, move, PLAYER_RADIUS, SOLIDS, BOUNDS, delta);
    if (target && (target.path.length === 0 || walk.blocked)) museum.target.current = null;
    player.vx = (player.x - x) / delta;
    player.vz = (player.z - z) / delta;
    museum.roomNow.current = roomAt(ROOMS, player.x, player.z, museum.roomNow.current);
    animate(person, walk.travelled / delta);

    const { root } = person;
    root.position.set(player.x, 0, player.z);
    root.rotation.y = player.heading;
    const { position } = camera;
    root.visible = Math.hypot(position.x - player.x, position.y - HEAD_HEIGHT, position.z - player.z) >= HIDE_WITHIN;
  });

  return (
    <primitive object={person.root}>
      <BlobShadow />
    </primitive>
  );
}

/** Plays the clip that fits how fast you actually covered ground, sped up or slowed to match it. */
function animate(person: ReturnType<typeof usePerson>, pace: number) {
  if (pace < STANDING) {
    person.play("idle");
    return;
  }
  const gait = pace > (WALK_SPEED + JOG_SPEED) / 2 ? GAITS.jog : GAITS.walk;
  const action = person.play(gait, { sync: true });
  action.timeScale = Math.min(TIME_SCALE[1], Math.max(TIME_SCALE[0], pace / CLIPS[gait].speedMps!));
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
