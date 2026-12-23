"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ClickMark, PlayerState } from "@/components/town/town-context";
import { CAST } from "@/data/museum-cast";
import { type Actor, BODY_RADIUS, createCrowd } from "@/lib/museum/crowd";
import { findSight, type Interest, reachesPerson, reachesSight, type Sight, talkingSpot } from "@/lib/museum/interest";
import { CLOSED_WINGS, ROOMS, SPAWN } from "@/lib/museum/plan";
import { route } from "@/lib/museum/route";
import { type RoomId, roomAt, toWorld } from "@/lib/museum/space";
import type { Point } from "@/lib/town/pathfinding";
import type { MuseumControls, Sightline, Walk } from "./museum-context";
import { MANIFEST } from "./render/manifest";
import { createSoundscape } from "./sound/soundscape";

/** A tap inside a closed wing walks you this far short of its doors. */
const DOOR_STANDOFF = 1.2;
/** Near enough to where you should stand to talk to someone who sits, in metres. */
const IN_FRONT = 0.9;
/** How far past its doorway a visit to a room begins. */
const INSIDE = 2.4;

/** Everything about your visit but where the camera is: where you walk, what is within reach and what you have open. */
export interface Visit extends Omit<MuseumControls, "focus"> {
  /** What you are looking at or who you are talking to. */
  open: Interest | null;
  /** What you could use from where you stand. */
  nearby: Interest | null;
  /** Stops looking or talking. */
  close: () => void;
  /** Walks to a room, just past its doorway. */
  visitRoom: (room: RoomId) => void;
}

/** Your visit, from the spawn. `onOpen` is called as something opens. */
export function useVisit(onOpen: (interest: Interest) => void): Visit {
  const opened = useRef(onOpen);
  opened.current = onOpen;
  const player = useRef<PlayerState>({ x: SPAWN.x, z: SPAWN.z, heading: SPAWN.heading, vx: 0, vz: 0 });
  const walk = useRef<Walk | null>(null);
  const keys = useRef(new Set<string>());
  const clickMark = useRef<ClickMark | null>(null);
  const yaw = useRef(SPAWN.heading);
  const roomNow = useRef<RoomId>("hall");
  const people = useRef(new Map<string, Actor>());
  const sightline = useRef<Sightline | null>(null);
  const [crowd] = useState(gather);
  const [sound] = useState(createSoundscape);
  useEffect(() => () => sound.dispose(), [sound]);
  // Who has stopped for you.
  const held = useRef<string | null>(null);
  const [open, setOpen] = useState<Interest | null>(null);
  const [nearby, onNearby] = useState<Interest | null>(null);

  const go = useCallback((next: Walk | null) => {
    const last = walk.current;
    walk.current = next;
    last?.dropped?.();
  }, []);

  const holdOn = useCallback(
    (id: string | null) => {
      if (held.current) crowd.release(held.current);
      held.current = id;
      if (id) crowd.hold(id);
    },
    [crowd],
  );

  const close = useCallback(() => {
    holdOn(null);
    setOpen(null);
  }, [holdOn]);

  const walkTo = useCallback(
    (x: number, z: number) => {
      close();
      const path = route(player.current, reachable(x, z));
      const end = path[path.length - 1];
      if (!end) return;
      go({ path });
      clickMark.current = { x: end.x, z: end.z, at: performance.now() };
    },
    [close, go],
  );

  const visitRoom = useCallback(
    (room: RoomId) => {
      close();
      const to = room === "hall" ? SPAWN : toWorld(ROOMS[room], INSIDE, 0);
      go({ path: route(player.current, to) });
    },
    [close, go],
  );

  const use = useCallback(
    (interest: Interest) => {
      close();
      const you = player.current;
      const actor = interest.kind === "person" ? crowd.actor(interest.id) : undefined;
      const sight = findSight(interest);
      if (actor) holdOn(actor.id);
      const within = () => {
        if (!actor) return sight!.room === roomNow.current && reachesSight(you, sight!);
        return reachesPerson(you, actor) && (!actor.seated || apart(you, talkingSpot(you, actor)) < IN_FRONT);
      };
      const show = () => {
        if (!within()) return holdOn(null);
        const at = actor ?? sight!.centre;
        yaw.current = Math.atan2(at.x - you.x, at.z - you.z);
        setOpen(interest);
        opened.current(interest);
      };
      if (within()) return show();
      const to = actor ? talkingSpot(you, actor) : freeSpot(sight!, you, people.current.values());
      go({ path: [...route(you, to), to], then: show, dropped: () => holdOn(null) });
    },
    [close, crowd, go, holdOn],
  );

  return useMemo(
    () => ({ player, walk, keys, clickMark, yaw, roomNow, crowd, people, sound, sightline, open, nearby, onNearby, go, walkTo, visitRoom, use, close }),
    [crowd, sound, open, nearby, go, walkTo, visitRoom, use, close],
  );
}

/** Everyone who is in the museum today, with what their bodies can do. */
function gather() {
  const { avatars, clips } = MANIFEST.people;
  return createCrowd(CAST.map((member) => ({ member, clips: clips[avatars[member.avatar].gender].clips })));
}

/** Where a walk to (x, z) ends: in front of the doors when (x, z) is inside a closed wing. */
function reachable(x: number, z: number): Point {
  const room = roomAt(ROOMS, x, z, "hall");
  if (!CLOSED_WINGS.includes(room)) return { x, z };
  return toWorld(ROOMS[room], -DOOR_STANDOFF, 0);
}

/** The viewing spot nearest to you that nobody stands on. */
function freeSpot(sight: Sight, you: Point, people: Iterable<Actor>): Point {
  const taken = Array.from(people);
  const near = [...sight.spots].sort((a, b) => apart(a, you) - apart(b, you));
  return near.find((spot) => taken.every((other) => apart(other, spot) > BODY_RADIUS * 2)) ?? near[0];
}

function apart(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.z - b.z);
}
