"use client";

import { Footprints, Volume2 } from "lucide-react";
import type { ReactNode } from "react";
import { BUTTON, KeyCap, MAIN_BUTTON, NO_TOUCH, TOUCH_ONLY } from "./kit";

interface WelcomeCardProps {
  onLookAround: () => void;
  /** Sets off with the guide. */
  onTour: () => void;
}

/** The hello over the entrance hall, before you start walking. It waits for the loading page to fade. */
export function WelcomeCard({ onLookAround, onTour }: WelcomeCardProps) {
  return (
    <div className="pointer-events-auto absolute inset-0 z-50 grid place-items-center overflow-y-auto bg-[#241c12]/20 p-4 animate-in fade-in delay-500 duration-500 fill-mode-backwards motion-reduce:animate-none">
      <section
        aria-labelledby="museum-welcome-title"
        className="w-full max-w-md rounded-3xl bg-[#fffdf8] p-6 text-neutral-900 shadow-[0_24px_70px_rgba(30,25,15,0.3)] ring-1 ring-black/5 animate-in zoom-in-95 delay-500 duration-500 fill-mode-backwards motion-reduce:animate-none sm:p-8 [@media(max-height:500px)]:max-w-2xl [@media(max-height:500px)]:p-5"
      >
        <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-amber-800">Now showing: 2026</p>
        <h2 id="museum-welcome-title" className="mt-2 text-3xl font-bold leading-tight tracking-tight">
          A year of Music Assistant
        </h2>
        <p className="mt-3 text-[15px] leading-relaxed text-neutral-700">
          Music Assistant is a free music server for your home. Everything here arrived in one year, with a wing for each
          season and a room for the people behind it.
        </p>
        <ul className="mt-5 space-y-2.5 text-sm text-neutral-700">
          <Hint keys="WASD" touch="Tap the floor">
            to walk
          </Hint>
          <Hint keys="Drag" touch="Drag">
            to look around
          </Hint>
          <Hint keys="E" touch="Tap the button">
            to look closer or talk to someone
          </Hint>
        </ul>
        <div className="mt-6 grid gap-2 sm:grid-cols-2">
          <button type="button" autoFocus onClick={onLookAround} className={`${MAIN_BUTTON} !min-h-12`}>
            <Footprints className="size-4" aria-hidden />
            Look around
          </button>
          <button type="button" onClick={onTour} className={`${BUTTON} !min-h-12`}>
            Take a tour
          </button>
        </div>
        <p className="mt-4 flex items-center justify-center gap-1.5 text-[13px] text-neutral-500">
          <Volume2 className="size-4 shrink-0" aria-hidden />
          Sound starts now. You can mute it at the top left.
        </p>
      </section>
    </div>
  );
}

/** One way to get about: with keys and a mouse, or on a touch screen. */
function Hint({ keys, touch, children }: { keys: string; touch: string; children: ReactNode }) {
  return (
    <li>
      <span className={`mr-2 inline-flex w-16 ${NO_TOUCH}`}>
        <KeyCap>{keys}</KeyCap>
      </span>
      <strong className={`font-semibold text-neutral-900 ${TOUCH_ONLY}`}>{touch}</strong> {children}
    </li>
  );
}
