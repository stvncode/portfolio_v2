"use client";

import { ArrowLeft, ChevronDown, Map as MapIcon, Volume2, VolumeX } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { WINGS } from "@/data/museum";
import { DISPLAY_TITLES, type DisplayId, PORTRAITS } from "@/lib/museum/contributor-facts";
import { roomTitle } from "@/lib/museum/exhibit-facts";
import type { Interest } from "@/lib/museum/interest";
import type { RoomId } from "@/lib/museum/space";
import { keepScrollKeys } from "./keys";
import { FOCUS, KeyCap, PRESS, PRESS_ROUND } from "./kit";

interface HudProps {
  /** The room you are in. */
  room: RoomId;
  muted: boolean;
  onMute: () => void;
  /** You picked a room or a piece from the list. */
  onVisit: (to: RoomId | Interest) => void;
}

const CHIP = `inline-flex ${PRESS} items-center justify-center gap-2 rounded-full bg-[#fffdf8]/95 px-3 text-sm font-medium text-neutral-800 shadow-[0_4px_14px_rgba(30,25,15,0.14)] ring-1 ring-black/5 backdrop-blur transition hover:bg-white [@media(pointer:coarse)]:min-w-11 ${FOCUS}`;
const ROW = `flex ${PRESS} min-w-0 flex-1 items-center rounded-xl px-3 py-2 text-left text-sm transition hover:bg-black/5 ${FOCUS}`;

/** Every room in the order you walk them, with what there is to see in it. */
const ROOM_LIST: { room: RoomId; pieces: { interest: Interest; title: string }[] }[] = [
  { room: "hall", pieces: [] },
  ...WINGS.map(({ release, exhibits }) => ({
    room: release,
    pieces: exhibits.map(({ id, title }) => ({ interest: { kind: "exhibit", id } as const, title })),
  })),
  {
    room: "contributors",
    pieces: [
      ...(Object.keys(DISPLAY_TITLES) as DisplayId[]).map((id) => ({ interest: { kind: "display", id } as const, title: DISPLAY_TITLES[id] })),
      ...PORTRAITS.map(({ login }) => ({ interest: { kind: "portrait", id: login } as const, title: `@${login}` })),
    ],
  },
];

/** The corners of the screen: the way back, the list of rooms (the M key too), the sound, and the room you are in. */
export function Hud({ room, muted, onMute, onVisit }: HudProps) {
  const [open, setOpen] = useState(false);
  const menu = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => {
    // The list goes away with what has the focus in it.
    if (menu.current?.contains(document.activeElement)) button.current?.focus();
    setOpen(false);
  }, []);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key.toLowerCase() !== "m" || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
      if (open) close();
      else setOpen(true);
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, close]);

  useEffect(() => {
    if (!open) return;
    // On the way down, so Escape closes the list and not also the panel beside it.
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      close();
    }
    function handlePointerDown(event: PointerEvent) {
      if (!menu.current?.contains(event.target as Node)) setOpen(false);
    }
    window.addEventListener("keydown", handleKeyDown, true);
    window.addEventListener("pointerdown", handlePointerDown, true);
    return () => {
      window.removeEventListener("keydown", handleKeyDown, true);
      window.removeEventListener("pointerdown", handlePointerDown, true);
    };
  }, [open, close]);

  function visit(to: RoomId | Interest) {
    setOpen(false);
    onVisit(to);
  }

  return (
    <>
      <div className="pointer-events-auto absolute left-3 top-3 z-40 flex items-center gap-2 sm:left-4 sm:top-4">
        <Link href="/" className={CHIP} aria-label="Back to steventravers.fr">
          <ArrowLeft className="size-4" aria-hidden />
          <span className="max-sm:hidden">steventravers.fr</span>
        </Link>
        <div ref={menu}>
          <button
            ref={button}
            type="button"
            className={CHIP}
            aria-expanded={open}
            aria-controls="museum-rooms"
            aria-keyshortcuts="M"
            onClick={() => setOpen(!open)}
          >
            <MapIcon className="size-4" aria-hidden />
            Rooms
            <KeyCap aria-hidden>M</KeyCap>
          </button>
          {open && <RoomList room={room} onVisit={visit} />}
        </div>
        <button type="button" className={CHIP} onClick={onMute} aria-label={muted ? "Turn the sound on" : "Turn the sound off"}>
          {muted ? <VolumeX className="size-4" aria-hidden /> : <Volume2 className="size-4" aria-hidden />}
        </button>
      </div>
      <p className="pointer-events-none absolute bottom-4 left-4 z-20 rounded-full bg-black/60 px-3.5 py-1.5 text-sm text-white backdrop-blur-sm">
        {roomTitle(room)}
      </p>
    </>
  );
}

/** The rooms, one of them unfolded: the one you are in, to begin with. */
function RoomList({ room, onVisit }: { room: RoomId; onVisit: (to: RoomId | Interest) => void }) {
  const [unfolded, setUnfolded] = useState<RoomId | null>(room);
  return (
    <nav
      id="museum-rooms"
      aria-label="Rooms"
      onKeyDown={keepScrollKeys}
      className="absolute left-0 top-full mt-2 max-h-[calc(100dvh-5rem)] w-[min(20rem,calc(100vw-1.5rem))] overflow-y-auto overscroll-contain rounded-2xl bg-[#fffdf8]/95 p-1.5 text-neutral-900 shadow-xl ring-1 ring-black/5 backdrop-blur animate-in fade-in slide-in-from-top-2 motion-reduce:animate-none"
    >
      <ul>
        {ROOM_LIST.map(({ room: id, pieces }) => {
          const isOpen = unfolded === id && pieces.length > 0;
          return (
            <li key={id}>
              <div className="flex items-center">
                <button type="button" onClick={() => onVisit(id)} aria-current={id === room ? "location" : undefined} className={`${ROW} gap-2`}>
                  <span className="flex-1 font-semibold">{roomTitle(id)}</span>
                  {id === room && <span className="text-[13px] text-amber-800">You are here</span>}
                </button>
                {pieces.length > 0 && (
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    aria-label={`What's in ${roomTitle(id)}`}
                    onClick={() => setUnfolded(isOpen ? null : id)}
                    className={`grid ${PRESS_ROUND} shrink-0 place-items-center rounded-xl text-neutral-600 transition hover:bg-black/5 ${FOCUS}`}
                  >
                    <ChevronDown className={`size-4 transition-transform motion-reduce:transition-none ${isOpen ? "rotate-180" : ""}`} aria-hidden />
                  </button>
                )}
              </div>
              {isOpen && (
                <ul className="mb-2 ml-4 border-l border-black/10 pl-1.5">
                  {pieces.map(({ interest, title }) => (
                    <li key={interest.id} className="flex">
                      <button type="button" onClick={() => onVisit(interest)} className={`${ROW} text-neutral-700`}>
                        {title}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
