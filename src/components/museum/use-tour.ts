"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { reachesPerson } from "@/lib/museum/interest";
import { route } from "@/lib/museum/route";
import type { TalkClip } from "@/lib/museum/talk";
import { continueTour, type RouteId, startTour, type Stop, type Tour, type TourEvent } from "@/lib/museum/tour";
import type { Point } from "@/lib/town/pathfinding";
import type { MuseumControls } from "./museum-context";

const GUIDE = "jules";
/** How often the two of you are checked on, in milliseconds. You set off at the first check, a little after the guide. */
const CHECK_EVERY = 500;
/** You hear the guide from this much further away than you talk to someone, in metres. */
const EARSHOT = 2.1;
/** This close to where you stand at a stop, in metres, you are there. */
const THERE = 1;
const TALKING: TalkClip[] = ["talk", "present", "talk_relaxed", "talk_happy"];

export interface TourControls {
  tour: Tour | null;
  /** The stop to look at with the guide: null on the way, at introductions and once you walk off. */
  stop: Stop | null;
  start: (route: RouteId) => void;
  send: (event: TourEvent) => void;
  /** Walks you to where the guide waits. */
  catchUp: () => void;
  leave: () => void;
  /** You go your own way: the camera is yours, and you don't follow the guide any more until the next stop. */
  roam: () => void;
}

/**
 * The guided tour: the guide leads the way, you follow until you go your own way, and they wait for you.
 * `busy` is true while something else is open, which the tour waits for.
 */
export function useTour({ player, yaw, walk, go, crowd }: Omit<MuseumControls, "focus">, busy: boolean): TourControls {
  const [tour, setTour] = useState<Tour | null>(null);
  const [roaming, setRoaming] = useState(false);
  // Whether you go along with the guide, until you go your own way.
  const along = useRef(false);
  const stop = tour?.stops[tour.stop] ?? null;
  const { phase, line } = tour ?? {};

  const send = useCallback((event: TourEvent) => setTour((current) => current && continueTour(current, event)), []);
  const follow = useCallback(() => {
    if (!stop) return;
    go({
      path: [...route(player.current, stop.you), stop.you],
      unhurried: true,
      dropped: () => {
        along.current = false;
      },
    });
    along.current = true;
  }, [stop, player, go]);

  // Off to the next stop, or back to their own business once the tour is over.
  useEffect(() => {
    if (!stop) return;
    crowd.send(GUIDE, stop.guide);
    along.current = true;
    return () => {
      if (along.current) go(null);
    };
  }, [stop, crowd, go]);
  const touring = tour !== null;
  useEffect(() => {
    if (!touring) return;
    return () => crowd.send(GUIDE, null);
  }, [touring, crowd]);

  // Whether the guide is there yet, and you. A walk you are on is never cut short.
  useEffect(() => {
    if (!stop || busy || (phase !== "walking" && phase !== "waiting")) return;
    const timer = window.setInterval(() => {
      const arrived = crowd.arrived(GUIDE);
      const there = apart(player.current, stop.you) < THERE;
      const together = arrived && (there || reachesPerson(player.current, crowd.actor(GUIDE), EARSHOT));
      if (together && !walk.current) send(phase === "waiting" ? { type: "joined" } : { type: "arrived", together });
      else if (along.current && !walk.current && !there) follow();
      else if (arrived && !along.current) send({ type: "arrived", together: false });
    }, CHECK_EVERY);
    return () => window.clearInterval(timer);
  }, [stop, phase, busy, crowd, player, walk, follow, send]);

  // They have something to say: both of you stop and turn to each other.
  const together = phase === "talking" || phase === "asking" || phase === "answered";
  useEffect(() => {
    if (!stop || !together) return;
    setRoaming(false);
    yaw.current = stop.you.facing;
    crowd.hold(GUIDE);
    return () => crowd.release(GUIDE);
  }, [stop, together, crowd, yaw]);

  const right = tour?.answer == null ? null : (stop?.question?.answers[tour.answer]?.right ?? null);
  useEffect(() => {
    if (busy) return;
    if (phase === "talking") crowd.act(GUIDE, TALKING[(line ?? 0) % TALKING.length]);
    if (phase === "asking") crowd.act(GUIDE, "think");
    if (phase === "answered") crowd.act(GUIDE, right ? "clap" : "shrug");
  }, [phase, line, right, busy, crowd]);

  return {
    tour,
    stop: together && !roaming && stop?.sight ? stop : null,
    start: useCallback((id: RouteId) => setTour(startTour(id)), []),
    send,
    catchUp: follow,
    leave: useCallback(() => setTour(null), []),
    roam: useCallback(() => {
      along.current = false;
      setRoaming(true);
    }, []),
  };
}

function apart(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.z - b.z);
}
