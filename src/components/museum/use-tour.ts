"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { route } from "@/lib/museum/route";
import type { TalkClip } from "@/lib/museum/talk";
import { continueTour, type RouteId, startTour, type Stop, type Tour, type TourEvent } from "@/lib/museum/tour";
import type { Point } from "@/lib/town/pathfinding";
import type { MuseumControls, Walk } from "./museum-context";

const GUIDE = "jules";
/** The guide sets off first: you follow this much later, in milliseconds. */
const HEAD_START = 700;
/** How often the two of you are checked on, in milliseconds. */
const CHECK_EVERY = 200;
/** This close to the guide, in metres, you can hear them. */
const EARSHOT = 4.5;
/** Someone in your way ends a walk early: this far from its end, in metres, you try again after this long, in milliseconds. */
const SHORT = 1;
const TRY_AGAIN = 500;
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
  /** You walk about by yourself: the camera is yours until the next stop. */
  roam: () => void;
}

/**
 * The guided tour: the guide leads the way, you follow until you go your own way, and they wait for you.
 * `busy` is true while something else is open, which the tour waits for.
 */
export function useTour({ player, yaw, walk, go, crowd }: Omit<MuseumControls, "focus">, busy: boolean): TourControls {
  const [tour, setTour] = useState<Tour | null>(null);
  const [roaming, setRoaming] = useState(false);
  // The walk after the guide, while you are on it.
  const following = useRef<Walk | null>(null);
  const stop = tour?.stops[tour.stop] ?? null;
  const { phase, line } = tour ?? {};

  const send = useCallback((event: TourEvent) => setTour((current) => current && continueTour(current, event)), []);
  const follow = useCallback(
    (to: Point) => {
      const next: Walk = {
        path: [...route(player.current, to), to],
        unhurried: true,
        then() {
          if (Math.hypot(player.current.x - to.x, player.current.z - to.z) < SHORT) return;
          window.setTimeout(() => following.current === next && walk.current === null && follow(to), TRY_AGAIN);
        },
        dropped: () => {
          following.current = null;
        },
      };
      go(next);
      following.current = next;
    },
    [player, walk, go],
  );

  // Off to the next stop, or back to their own business once the tour is over.
  useEffect(() => {
    if (!stop) return;
    crowd.send(GUIDE, stop.guide);
    const timer = window.setTimeout(() => follow(stop.you), HEAD_START);
    return () => window.clearTimeout(timer);
  }, [stop, crowd, follow]);
  const touring = tour !== null;
  useEffect(() => {
    if (!touring) return;
    return () => crowd.send(GUIDE, null);
  }, [touring, crowd]);

  // Whether the guide is there yet, and you.
  useEffect(() => {
    if (!stop || busy || (phase !== "walking" && phase !== "waiting")) return;
    const timer = window.setInterval(() => {
      if (!crowd.arrived(GUIDE)) return;
      const guide = crowd.actor(GUIDE);
      const you = player.current;
      const near = Math.hypot(guide.x - you.x, guide.z - you.z) < EARSHOT;
      const onTheWay = following.current !== null && (walk.current === following.current || !near);
      const together = near && !onTheWay;
      if (phase === "waiting") return together ? send({ type: "joined" }) : undefined;
      if (together || !onTheWay) send({ type: "arrived", together });
    }, CHECK_EVERY);
    return () => window.clearInterval(timer);
  }, [stop, phase, busy, crowd, player, walk, send]);

  // They have something to say: both of you stop and turn to each other.
  const together = phase === "talking" || phase === "asking" || phase === "answered";
  useEffect(() => {
    if (!stop || !together) return;
    setRoaming(false);
    go(null);
    yaw.current = stop.you.facing;
    crowd.hold(GUIDE);
    return () => crowd.release(GUIDE);
  }, [stop, together, crowd, go, yaw]);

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
    catchUp: useCallback(() => stop && follow(stop.you), [stop, follow]),
    leave: useCallback(() => {
      go(null);
      setTour(null);
    }, [go]),
    roam: useCallback(() => setRoaming(true), []),
  };
}
