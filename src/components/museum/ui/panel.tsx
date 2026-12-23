"use client";

import { X } from "lucide-react";
import { type KeyboardEvent, type ReactNode, useEffect, useRef } from "react";
import { FOCUS, PRESS_ROUND } from "./kit";

/** The panel's width, up to half the screen's, and how far it keeps off the edge. */
const WIDTH = 420;
const MARGIN = 16;
/** The sheet's share of the screen's height. */
const SHEET = 0.5;
/** A screen this low, a phone on its side, has no room for a card at the bottom. */
const LOW = 500;

/** For a card at the bottom of the screen: on a low one it stands where the panel does. */
export const BESIDE_WHEN_LOW =
  "[@media(max-height:500px)]:bottom-4 [@media(max-height:500px)]:left-auto [@media(max-height:500px)]:right-4 [@media(max-height:500px)]:max-h-[calc(100dvh-2rem)] [@media(max-height:500px)]:w-[min(420px,50vw)] [@media(max-height:500px)]:translate-x-0 [@media(max-height:500px)]:rounded-3xl";

interface PanelProps {
  /** Names the panel for screen readers. */
  label: string;
  onClose: () => void;
  children: ReactNode;
}

/**
 * The card beside what you are looking at: at the right, or a sheet at the bottom of upright screens. It takes the
 * focus when it opens. Give it a `key` per subject, so each one starts at the top.
 */
export function Panel({ label, onClose, children }: PanelProps) {
  const content = useRef<HTMLDivElement>(null);
  useEffect(() => content.current?.focus({ preventScroll: true }), []);

  return (
    <section
      aria-label={label}
      onKeyDown={keepScrollKeys}
      className="pointer-events-auto absolute inset-x-0 bottom-0 z-30 h-1/2 overflow-hidden rounded-t-3xl bg-[#fffdf8]/95 text-neutral-900 shadow-[0_20px_60px_rgba(30,25,15,0.25)] ring-1 ring-black/5 backdrop-blur animate-in fade-in slide-in-from-bottom-4 motion-reduce:animate-none landscape:inset-y-4 landscape:left-auto landscape:right-4 landscape:h-auto landscape:w-[min(420px,50vw)] landscape:rounded-3xl landscape:slide-in-from-bottom-0 landscape:slide-in-from-right-4"
    >
      <div ref={content} tabIndex={-1} className="h-full select-text overflow-y-auto overscroll-contain p-6 outline-none">
        {children}
      </div>
      <button
        type="button"
        onClick={onClose}
        aria-label="Close"
        className={`absolute right-4 top-4 grid ${PRESS_ROUND} place-items-center rounded-full bg-[#fffdf8] text-neutral-600 shadow-sm ring-1 ring-black/10 transition hover:bg-white hover:text-neutral-900 ${FOCUS}`}
      >
        <X className="size-4" aria-hidden />
      </button>
    </section>
  );
}

/** The shares of a `width` by `height` screen the panel covers, for the camera to keep what it looks at beside it. */
export function panelCover(width: number, height: number): { right: number; bottom: number } {
  return width > height ? { right: (Math.min(WIDTH, width / 2) + MARGIN) / width, bottom: 0 } : { right: 0, bottom: SHEET };
}

/** The shares of the screen a card covers: `high` pixels of the bottom, or as much as the panel when the screen is low. */
export function cardCover(width: number, height: number, high: number): { right: number; bottom: number } {
  return height > LOW ? { right: 0, bottom: high / height } : panelCover(width, height);
}

/** Keeps the up and down arrows for scrolling: the page would walk with them. */
function keepScrollKeys(event: KeyboardEvent) {
  if (event.key === "ArrowUp" || event.key === "ArrowDown") event.stopPropagation();
}
