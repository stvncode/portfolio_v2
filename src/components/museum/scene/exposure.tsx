"use client";

import { useFrame } from "@react-three/fiber";
import { useRef } from "react";
import { ROOMS } from "@/lib/museum/plan";
import { type RoomId, roomAt } from "@/lib/museum/space";

/** Stops of exposure on top of the bake's, per room, as a photographer would meter each one. */
const ROOM_EV: Partial<Record<RoomId, number>> = { hall: 0.3 };
/** Seconds the exposure takes to settle in a new room, like an eye adjusting. */
const ADAPT = 0.8;
const MAX_FRAME = 0.1;

/** Exposes the frame for the room the camera is in, easing across when it moves into another. */
export function Exposure() {
  const room = useRef<RoomId>("hall");
  const ev = useRef<number | null>(null);

  useFrame(({ gl, camera }, delta) => {
    room.current = roomAt(ROOMS, camera.position.x, camera.position.z, room.current);
    const target = ROOM_EV[room.current] ?? 0;
    const settle = 1 - Math.exp(-Math.min(delta, MAX_FRAME) / ADAPT);
    ev.current = ev.current === null ? target : ev.current + (target - ev.current) * settle;
    gl.toneMappingExposure = 2 ** ev.current;
  });

  return null;
}
