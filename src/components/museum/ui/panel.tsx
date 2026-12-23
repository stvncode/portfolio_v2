"use client";

import { X } from "lucide-react";
import { type KeyboardEvent, type ReactNode, useEffect, useRef } from "react";
import { FOCUS } from "./kit";

/** From this width up the panel stands at the right; below it is a sheet at the bottom. */
const WIDE_FROM = 768;
const WIDTH = 420;
const MARGIN = 16;
/** The sheet's share of the screen's height. */
const SHEET = 0.5;

interface PanelProps {
  /** Names the panel for screen readers. */
  label: string;
  onClose: () => void;
  children: ReactNode;
}

/**
 * The card beside what you are looking at: at the right of wide screens, a sheet at the bottom of phones. It takes the
 * focus when it opens. Give it a `key` per subject, so each one starts at the top.
 */
export function Panel({ label, onClose, children }: PanelProps) {
  const content = useRef<HTMLDivElement>(null);
  useEffect(() => content.current?.focus({ preventScroll: true }), []);

  return (
    <section
      aria-label={label}
      onKeyDown={keepScrollKeys}
      className="pointer-events-auto absolute inset-x-0 bottom-0 z-30 h-1/2 overflow-hidden rounded-t-3xl bg-[#fffdf8]/95 text-neutral-900 shadow-[0_20px_60px_rgba(30,25,15,0.25)] ring-1 ring-black/5 backdrop-blur animate-in fade-in slide-in-from-bottom-4 motion-reduce:animate-none md:inset-y-4 md:left-auto md:right-4 md:h-auto md:w-[420px] md:rounded-3xl md:slide-in-from-bottom-0 md:slide-in-from-right-4"
    >
      <div ref={content} tabIndex={-1} className="h-full select-text overflow-y-auto overscroll-contain p-6 outline-none">
        {children}
      </div>
      <button
        type="button"
        onClick={onClose}
        aria-label="Close"
        className={`absolute right-4 top-4 grid size-10 place-items-center rounded-full bg-[#fffdf8] text-neutral-600 shadow-sm ring-1 ring-black/10 transition hover:bg-white hover:text-neutral-900 ${FOCUS}`}
      >
        <X className="size-4" aria-hidden />
      </button>
    </section>
  );
}

/** The shares of a `width` by `height` screen the panel covers, for the camera to keep what it looks at beside it. */
export function panelCover(width: number, height: number): { right: number; bottom: number } {
  return width >= WIDE_FROM && height > 0 ? { right: (WIDTH + MARGIN) / width, bottom: 0 } : { right: 0, bottom: SHEET };
}

/** Keeps the up and down arrows for scrolling: the page would walk with them. */
function keepScrollKeys(event: KeyboardEvent) {
  if (event.key === "ArrowUp" || event.key === "ArrowDown") event.stopPropagation();
}
