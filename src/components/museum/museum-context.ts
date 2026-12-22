"use client";

import { createContext, type MutableRefObject, useContext } from "react";
import type { ClickMark, PlayerState, WalkTarget } from "@/components/town/town-context";
import type { RoomId } from "@/lib/museum/space";

/** A press that moves further than this before it lifts, in CSS pixels, is a drag and not a tap. */
export const TAP_SLOP = 6;

export interface MuseumControls {
  player: MutableRefObject<PlayerState>;
  target: MutableRefObject<WalkTarget | null>;
  /** Keys held right now, as `KeyboardEvent.key` values lowercased. */
  keys: MutableRefObject<Set<string>>;
  /** Where the last walk is heading, for the marker on the floor. */
  clickMark: MutableRefObject<ClickMark | null>;
  /** The way the camera looks, as a heading (0 looks along +z). The walking keys follow it. */
  yaw: MutableRefObject<number>;
  /** The room you are in. It stays the same while you are in a doorway. */
  roomNow: MutableRefObject<RoomId>;
  /** Walks to the floor point (x, z), around anything in the way. */
  walkTo: (x: number, z: number) => void;
}

export const MuseumContext = createContext<MuseumControls | null>(null);

export function useMuseum(): MuseumControls {
  const controls = useContext(MuseumContext);
  if (!controls) throw new Error("useMuseum must be used inside the museum");
  return controls;
}
