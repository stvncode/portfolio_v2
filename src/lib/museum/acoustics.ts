import { RELEASES } from "@/data/museum";
import { FINISHES, ROOMS, SLOTS, standOf } from "@/lib/museum/plan";
import { localRect, roomAt, type RoomId } from "@/lib/museum/space";
import type { Rect } from "@/lib/town/movement";
import type { Point } from "@/lib/town/pathfinding";

export type Surface = "stone" | "wood";

/** A sculpture that plays music, and the floor it and its room take up. */
export interface MusicPiece {
  /** The exhibit's id, and its loop's file name. */
  id: string;
  room: RoomId;
  stand: Rect;
  area: Rect;
}

/** You hear a sculpture's music this many metres from its stand, and at full level within the first few. */
export const MUSIC_REACH = 7;
const MUSIC_FULL = 1;
/** What is left of a sound from another room. */
const THROUGH_WALLS = 0.2;
/** A room's music is worth loading this close to its walls, in metres. */
const NEAR_ROOM = 6;
/** The piece you hear stays until another is this much louder, so two never take turns at the midpoint. */
const KEEP = 1.3;
/** How much more a piece you face counts, and less one behind you: some are too close together to tell by distance. */
const FACING = 0.6;
/** A step this many metres away is half as loud as your own, and further than the reach isn't played. */
const STEP_HALF = 2;
const STEP_REACH = 14;
/** The room's murmur, as a share of the hall's. */
const MURMUR_WING = 0.5;
const MURMUR_ELSEWHERE = 0.25;
/** How far to one side a sound can go, 1 being one ear only. */
const WIDEST = 0.8;

/** The sculptures that play music. */
export const MUSIC: MusicPiece[] = [
  "smart-fades-beat-matching",
  "smart-shuffle",
  "sendspin-visualizer-hue-sync",
  "ai-radio-dj",
  "multichannel-players",
].map((id) => {
  const room = ROOMS[SLOTS[id].room];
  return { id, room: room.id, stand: standOf(id), area: localRect(room, room.depth / 2, 0, room.depth, room.width) };
});

/** What a floor point sounds like underfoot. In a doorway it goes by `room`. */
export function surfaceAt(at: Point, room: RoomId): Surface {
  return FINISHES[roomAt(ROOMS, at.x, at.z, room)].floor === "hall_floor" ? "stone" : "wood";
}

/** Whether a piece's room is close enough to have its music ready. */
export function isNearRoom(at: Point, piece: MusicPiece): boolean {
  return gapTo(piece.area, at) < NEAR_ROOM;
}

/** How loud a piece's music is for someone at `at` in `room`: 1 right in front of it, 0 out of reach. */
export function musicLevel(at: Point, room: RoomId, piece: MusicPiece): number {
  const far = (gapTo(piece.stand, at) - MUSIC_FULL) / (MUSIC_REACH - MUSIC_FULL);
  const near = 1 - Math.min(Math.max(far, 0), 1);
  return near * near * (room === piece.room ? 1 : THROUGH_WALLS);
}

/**
 * The one piece you hear at `at` in `room`: the loudest, favouring the ones you face along `yaw` and `current`.
 * Null when all are out of reach.
 */
export function audiblePiece(at: Point, yaw: number, room: RoomId, current: MusicPiece | null): MusicPiece | null {
  let best: MusicPiece | null = null;
  let loudest = 0;
  for (const piece of MUSIC) {
    const level = musicLevel(at, room, piece) * (1 + FACING * ahead(at, yaw, piece.stand)) * (piece === current ? KEEP : 1);
    if (level <= loudest) continue;
    best = piece;
    loudest = level;
  }
  return best;
}

/** How loud a footstep at `at` is for ears at `ears`, 1 being your own and 0 too far away to play. */
export function stepLevel(ears: Point, at: Point, sameRoom: boolean): number {
  const distance = Math.hypot(at.x - ears.x, at.z - ears.z);
  if (distance > STEP_REACH) return 0;
  return (sameRoom ? 1 : THROUGH_WALLS) / (1 + (distance / STEP_HALF) ** 2);
}

/** How loud the visitors' murmur is in a room: 1 in the hall, less in the wings, least anywhere else. */
export function murmurLevel(room: RoomId): number {
  if (room === "hall") return 1;
  return (RELEASES as readonly string[]).includes(room) ? MURMUR_WING : MURMUR_ELSEWHERE;
}

/** Which side a sound comes from for someone facing along `yaw`: -1 left to 1 right. */
export function panOf(ears: Point, yaw: number, at: Point): number {
  const dx = at.x - ears.x;
  const dz = at.z - ears.z;
  const right = dz * Math.sin(yaw) - dx * Math.cos(yaw);
  // The extra metre keeps what is right beside you from jumping between your ears.
  return (WIDEST * right) / Math.hypot(dx, dz, 1);
}

/** Picks one of `count` variants, never `last` again. `random` is 0 up to 1. */
export function nextVariant(count: number, last: number, random: number): number {
  return (last + 1 + Math.floor(random * (count - 1))) % count;
}

/** How far ahead a point is of someone facing along `yaw`: 1 straight ahead to -1 right behind. */
function ahead(at: Point, yaw: number, target: Point): number {
  const dx = target.x - at.x;
  const dz = target.z - at.z;
  return (dx * Math.sin(yaw) + dz * Math.cos(yaw)) / Math.hypot(dx, dz, 1);
}

/** Metres from a floor point to the nearest edge of a rect, 0 inside it. */
function gapTo(rect: Rect, at: Point): number {
  return Math.hypot(Math.max(Math.abs(at.x - rect.x) - rect.w / 2, 0), Math.max(Math.abs(at.z - rect.z) - rect.d / 2, 0));
}
