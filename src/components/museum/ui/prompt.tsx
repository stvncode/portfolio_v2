"use client";

import { useRef } from "react";
import { findExhibit } from "@/data/museum";
import { DISPLAY_TITLES } from "@/lib/museum/contributor-facts";
import type { Interest } from "@/lib/museum/interest";
import { FOCUS, KeyCap } from "./kit";

interface PromptProps {
  /** What is within reach, or null. */
  interest: Interest | null;
  /** The name of who is within reach, for a person. */
  name?: string;
  onUse: () => void;
}

/** What you can do right here, at the bottom of the screen. It fades with its last words when you walk on. */
export function Prompt({ interest, name, onUse }: PromptProps) {
  const last = useRef({ verb: "", subject: "" });
  if (interest) last.current = wordsFor(interest, name);
  const { verb, subject } = last.current;
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-16 z-20 flex justify-center px-4 md:bottom-5">
      <button
        type="button"
        onClick={onUse}
        aria-keyshortcuts="E"
        className={`flex min-h-12 min-w-0 items-center gap-2.5 rounded-full bg-[#fffdf8]/95 px-5 py-2 text-left text-sm text-neutral-900 shadow-[0_8px_28px_rgba(30,25,15,0.28)] ring-1 ring-black/5 backdrop-blur transition-[opacity,visibility] duration-200 hover:bg-white ${FOCUS} ${interest ? "pointer-events-auto visible opacity-100" : "invisible opacity-0"}`}
      >
        <KeyCap aria-hidden>E</KeyCap>
        <span className="shrink-0 text-neutral-600">{verb}</span>
        <span className="truncate font-semibold">{subject}</span>
      </button>
    </div>
  );
}

/** "Look closer" at a piece, or "Talk to" someone. */
function wordsFor(interest: Interest, name = ""): { verb: string; subject: string } {
  switch (interest.kind) {
    case "person":
      return { verb: "Talk to", subject: name };
    case "exhibit":
      return { verb: "Look closer", subject: findExhibit(interest.id)?.title ?? "" };
    case "portrait":
      return { verb: "Look closer", subject: `@${interest.id}` };
    case "display":
      return { verb: "Look closer", subject: DISPLAY_TITLES[interest.id] };
  }
}
