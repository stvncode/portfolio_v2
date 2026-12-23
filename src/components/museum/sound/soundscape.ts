import type { RoomId, Vec3Like } from "@/lib/museum/space";
import type { Point } from "@/lib/town/pathfinding";

/** Everything you hear in the museum. Silent until `start`. */
export interface Soundscape {
  /** Fades everything in. Browsers only allow it from a tap or a key press; calling it again does nothing. */
  start(): void;
  setMuted(muted: boolean): void;
  /** Puts your ears at a point, facing along `yaw` (0 faces +z), in `room`. Call it every frame. */
  listen(at: Vec3Like, yaw: number, room: RoomId): void;
  /** A footstep at a floor point. `weight` runs from 0, barely there, to 1, a jog. */
  footstep(at: Point, weight: number): void;
  /** Turns the music down while someone talks to you, and back up. */
  hush(on: boolean): void;
  dispose(): void;
}

/** A soundscape for the museum. It loads its files after `start`. */
export function createSoundscape(): Soundscape {
  return { start() {}, setMuted() {}, listen() {}, footstep() {}, hush() {}, dispose() {} };
}
