"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ClickMark, PlayerState } from "@/components/town/town-context";
import { CAST } from "@/data/museum-cast";
import { type Actor, BODY_RADIUS, createCrowd } from "@/lib/museum/crowd";
import { findSight, type Interest, reachesPerson, reachesSight, type Sight, talkingSpot } from "@/lib/museum/interest";
import { ROOMS, SPAWN } from "@/lib/museum/plan";
import { route } from "@/lib/museum/route";
import { type RoomId, toWorld } from "@/lib/museum/space";
import type { Point } from "@/lib/town/pathfinding";
import type { MuseumControls, Sightline, Walk } from "./museum-context";
import { MANIFEST } from "./render/manifest";
import { createSoundscape } from "./sound/soundscape";

/** Near enough to where you should stand to talk to someone who sits, in metres. */
const IN_FRONT = 0.9;
/** How often you walk up to something: whoever you go to may have sat down by the time you are there. */
const TRIES = 2;
/** How far past its doorway a visit to a room begins. */
const INSIDE = 2.4;

/** Everything about your visit but where the camera is: where you walk, what is within reach and what you have open. */
export interface Visit extends Omit<MuseumControls, "focus"> {
  /** What you are looking at or who you are talking to. */
  open: Interest | null;
  /** What you could use from where you stand. */
  nearby: Interest | null;
  /** Stops looking, talking or walking up to something. */
  close: () => void;
  /** Walks to a room: just past its doorway, or to the spawn for the hall. */
  visitRoom: (room: RoomId) => void;
}

interface VisitEvents {
  onOpen: (interest: Interest) => void;
  /** You set off for something you picked, instead of with the walking keys. */
  onSetOff: () => void;
}

/** Your visit, from the spawn. */
export function useVisit(events: VisitEvents): Visit {
  const latest = useRef(events);
  latest.current = events;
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
    clickMark.current = null;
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

  const setOff = useCallback(
    (next: Walk) => {
      go(next);
      latest.current.onSetOff();
    },
    [go],
  );

  const close = useCallback(() => {
    go(null);
    holdOn(null);
    setOpen(null);
  }, [go, holdOn]);

  const walkTo = useCallback(
    (x: number, z: number) => {
      close();
      const path = route(player.current, { x, z });
      const end = path[path.length - 1];
      if (!end) return;
      setOff({ path });
      clickMark.current = { x: end.x, z: end.z, at: performance.now() };
    },
    [close, setOff],
  );

  const visitRoom = useCallback(
    (room: RoomId) => {
      close();
      const to = room === "hall" ? SPAWN : toWorld(ROOMS[room], INSIDE, 0);
      setOff({ path: route(player.current, to) });
    },
    [close, setOff],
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
        const at = actor ?? sight!.centre;
        yaw.current = Math.atan2(at.x - you.x, at.z - you.z);
        setOpen(interest);
        latest.current.onOpen(interest);
      };
      const walkUp = (tries: number) => {
        if (within()) return show();
        if (tries === 0) return holdOn(null);
        const to = actor ? talkingSpot(you, actor) : freeSpot(sight!, you, people.current.values());
        setOff({ path: [...route(you, to), to], then: () => walkUp(tries - 1), dropped: () => holdOn(null) });
      };
      walkUp(TRIES);
    },
    [close, crowd, setOff, holdOn],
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

/** The viewing spot nearest to you that nobody stands on. */
function freeSpot(sight: Sight, you: Point, people: Iterable<Actor>): Point {
  const taken = Array.from(people);
  const near = [...sight.spots].sort((a, b) => apart(a, you) - apart(b, you));
  return near.find((spot) => taken.every((other) => apart(other, spot) > BODY_RADIUS * 2)) ?? near[0];
}

function apart(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.z - b.z);
}
