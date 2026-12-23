"use client";

import { createContext, type MutableRefObject, useContext } from "react";
import type { ClickMark, PlayerState } from "@/components/town/town-context";
import type { Actor, Crowd } from "@/lib/museum/crowd";
import type { Interest } from "@/lib/museum/interest";
import type { RoomId, Vec3Like } from "@/lib/museum/space";
import type { Stop } from "@/lib/museum/tour";
import type { Point } from "@/lib/town/pathfinding";
import type { Soundscape } from "./sound/soundscape";

/** A press that moves further than this before it lifts, in CSS pixels, is a drag and not a tap. */
export const TAP_SLOP = 6;

/** A walk you are on without the keys. */
export interface Walk {
  /** Waypoints still to walk, the last one being where it ends. */
  path: Point[];
  /** Keeps to a walking pace however far it is. */
  unhurried?: boolean;
  /** Called once you are there, or as near as people in the way allow. */
  then?: () => void;
  /** Called instead when the walk is ended or replaced on the way. */
  dropped?: () => void;
}

/** What the camera is on, and you with it. */
export type Focus =
  /** The hall, before you come in. */
  | { kind: "welcome" }
  /** Something up close: all of it, or one of its screenshots. */
  | { kind: "look"; at: Interest; part: number | null }
  /** Someone you talk to, by their id in the cast. */
  | { kind: "talk"; id: string }
  /** A stop of the tour that has something to see, with the guide beside it. */
  | { kind: "tour"; stop: Stop };

/** The line from the camera to what it is on. */
export interface Sightline {
  from: Vec3Like;
  to: Vec3Like;
}

export interface MuseumControls {
  player: MutableRefObject<PlayerState>;
  /** The walk you are on, if any. Start and end one with `go`. */
  walk: MutableRefObject<Walk | null>;
  /** Keys held right now, as `KeyboardEvent.key` values lowercased. */
  keys: MutableRefObject<Set<string>>;
  /** Where the last tapped walk is heading, for the marker on the floor. */
  clickMark: MutableRefObject<ClickMark | null>;
  /** The way the camera looks, as a heading (0 looks along +z). The walking keys follow it. */
  yaw: MutableRefObject<number>;
  /** The room you are in. It stays the same while you are in a doorway. */
  roomNow: MutableRefObject<RoomId>;
  crowd: Crowd;
  /** The people of the crowd who show, by id. */
  people: MutableRefObject<Map<string, Actor>>;
  sound: Soundscape;
  /** Null while you walk about. Otherwise you stand still. */
  focus: Focus | null;
  /** Set along with `focus`. Whoever stands in it dissolves. */
  sightline: MutableRefObject<Sightline | null>;
  /** Called with what is within reach whenever that changes. */
  onNearby: (interest: Interest | null) => void;
  /** Starts a walk in place of the one you are on; null just ends that one. */
  go: (walk: Walk | null) => void;
  /** Walks to the floor point (x, z), around anything in the way, and marks it on the floor. */
  walkTo: (x: number, z: number) => void;
  /** Looks at something up close or talks to someone, walking up first when they are out of reach. */
  use: (interest: Interest) => void;
}

export const MuseumContext = createContext<MuseumControls | null>(null);

export function useMuseum(): MuseumControls {
  const controls = useContext(MuseumContext);
  if (!controls) throw new Error("useMuseum must be used inside the museum");
  return controls;
}
