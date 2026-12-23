"use client";

import { useEffect, useState } from "react";
import { WINGS } from "@/data/museum";
import { SPAWN } from "@/lib/museum/plan";
import type { RoomId } from "@/lib/museum/space";
import { useMuseum } from "./museum-context";

const POLL_MS = 250;
/** Once you are this far from the doors, in metres, you know how to walk and the hint goes. */
const MOVED = 1;

/** The room you are in, and how to get about until you set off. */
export function Hud() {
  const museum = useMuseum();
  const [room, setRoom] = useState<RoomId>(museum.roomNow.current);
  const [moved, setMoved] = useState(false);

  useEffect(() => {
    const timer = window.setInterval(() => {
      const { x, z } = museum.player.current;
      setRoom(museum.roomNow.current);
      if (Math.hypot(x - SPAWN.x, z - SPAWN.z) > MOVED) setMoved(true);
    }, POLL_MS);
    return () => window.clearInterval(timer);
  }, [museum]);

  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-0 z-30 flex flex-wrap items-end justify-between gap-2 p-4 text-sm text-white">
      <p className="rounded-full bg-black/40 px-3 py-1.5 backdrop-blur-sm">{roomName(room)}</p>
      <p
        className={`rounded-full bg-black/40 px-3 py-1.5 backdrop-blur-sm transition-opacity duration-700 ${moved ? "opacity-0" : "opacity-100"}`}
      >
        Tap the floor or use WASD to walk · Shift to jog · Drag to look around
      </p>
    </div>
  );
}

/** "Entrance hall", or a wing's release and short name. */
function roomName(room: RoomId): string {
  const wing = WINGS.find((candidate) => candidate.release === room);
  return wing ? `${wing.release} · ${wing.name.split(":")[0]}` : "Entrance hall";
}
