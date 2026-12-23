"use client";

import { Footprints, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { CastMember } from "@/data/museum-cast";
import type { Beat, Conversation, Reply, TalkAction, TalkClip } from "@/lib/museum/talk";
import { PRESS, PRESS_ROUND } from "./kit";
import { BESIDE_WHEN_LOW } from "./panel";

interface TalkPanelProps {
  who: CastMember;
  /** Read at the start and followed to its end: give the panel a new `key` for a new conversation. */
  conversation: Conversation;
  /** Called at the start of everything they say, for their body to act out. */
  onSay: (clip: TalkClip) => void;
  /** You picked something to do together, which ends the conversation. */
  onAction: (action: TalkAction) => void;
  /** You said goodbye. */
  onClose: () => void;
}

const LETTERS_PER_SECOND = 70;

/** The card you talk to someone in: who they are, what they say and what you can answer. Escape is up to the page. */
export function TalkPanel({ who, conversation, onSay, onAction, onClose }: TalkPanelProps) {
  const [beatId, setBeatId] = useState(conversation.first);
  const card = useRef<HTMLElement>(null);
  const say = useRef(onSay);
  say.current = onSay;
  const beat = conversation.beats[beatId];

  useEffect(() => {
    say.current(beat.clip);
    // The reply you picked is gone, so the keyboard starts from the card again.
    card.current?.focus({ preventScroll: true });
    card.current?.scrollTo({ top: 0 });
  }, [beat]);

  const pick = (reply: Reply) => {
    if (reply.action) onAction(reply.action);
    else if (reply.next) setBeatId(reply.next);
    else onClose();
  };

  return (
    <section
      ref={card}
      tabIndex={-1}
      aria-labelledby="museum-talk-name"
      className={`pointer-events-auto absolute inset-x-0 bottom-0 z-30 max-h-[60dvh] overflow-y-auto overscroll-contain rounded-t-3xl bg-[#fffdf8]/95 px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-4 text-neutral-900 shadow-[0_20px_60px_rgba(30,25,15,0.25)] outline-none ring-1 ring-black/5 backdrop-blur animate-in fade-in slide-in-from-bottom-4 motion-reduce:animate-none md:px-6 md:py-5 landscape:inset-x-auto landscape:bottom-4 landscape:left-1/2 landscape:w-[640px] landscape:-translate-x-1/2 landscape:rounded-3xl ${BESIDE_WHEN_LOW}`}
    >
      <button
        type="button"
        onClick={onClose}
        aria-label="End the conversation"
        className={`float-right -mr-2 -mt-2 grid ${PRESS_ROUND} place-items-center rounded-full text-neutral-600 transition hover:bg-black/5 hover:text-neutral-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-900`}
      >
        <X className="size-4" aria-hidden />
      </button>
      <h2 id="museum-talk-name" className="inline text-lg font-bold leading-tight tracking-tight">
        {who.name}
      </h2>
      <p className="ml-2 inline text-[13px] text-neutral-600">{who.about}</p>
      <p className="sr-only" aria-live="polite">
        {beat.says}
      </p>
      <BeatView key={beatId} beat={beat} onPick={pick} />
    </section>
  );
}

/** One beat: the line, letter by letter, and the replies once it is out. */
function BeatView({ beat, onPick }: { beat: Beat; onPick: (reply: Reply) => void }) {
  const { shown, finish } = useLetters(beat.says);
  const done = shown >= beat.says.length;
  const onKey = useRef<(event: KeyboardEvent) => void>(() => {});
  onKey.current = (event) => {
    if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
    const reply = beat.replies[Number(event.key) - 1];
    if (!done && (reply || event.key === " " || event.key === "Enter")) {
      // On the close button these keys still press it.
      if (!reply && event.target instanceof HTMLButtonElement) return;
      event.preventDefault();
      finish();
    } else if (done && reply) {
      onPick(reply);
    }
  };

  useEffect(() => {
    const listener = (event: KeyboardEvent) => onKey.current(event);
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);

  return (
    <div onClick={done ? undefined : finish} className={done ? undefined : "cursor-pointer"}>
      <p aria-hidden className="mt-2 text-[15px] leading-snug text-neutral-800 md:text-[17px] md:leading-relaxed [@media(max-height:500px)]:text-[15px] [@media(max-height:500px)]:leading-snug">
        {beat.says.slice(0, shown)}
        <span className="opacity-0">{beat.says.slice(shown)}</span>
      </p>
      <ol
        className={`mt-3 flex flex-col gap-1.5 transition-opacity duration-200 motion-reduce:transition-none md:mt-4 md:flex-row md:flex-wrap md:gap-2 ${done ? "" : "invisible opacity-0"}`}
      >
        {beat.replies.map((reply, index) => (
          <li key={reply.text}>
            <ReplyButton reply={reply} number={index + 1} onPick={() => onPick(reply)} />
          </li>
        ))}
      </ol>
    </div>
  );
}

/** One thing you can answer. The ones that take you somewhere are filled. */
function ReplyButton({ reply, number, onPick }: { reply: Reply; number: number; onPick: () => void }) {
  const look = reply.action
    ? "bg-neutral-900 text-white shadow-sm hover:bg-neutral-700"
    : "bg-white text-neutral-900 ring-1 ring-black/10 hover:bg-neutral-100";
  return (
    <button
      type="button"
      onClick={onPick}
      aria-keyshortcuts={String(number)}
      className={`inline-flex ${PRESS} w-full items-center gap-2 rounded-full px-4 py-1.5 text-left text-sm font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-900 focus-visible:ring-offset-2 md:w-auto md:pl-2 [@media(pointer:coarse)]:pl-4 ${look}`}
    >
      <kbd
        aria-hidden
        className={`grid size-6 shrink-0 place-items-center rounded-md font-mono text-[13px] [@media(pointer:coarse)]:hidden ${reply.action ? "bg-white/15" : "bg-black/5"}`}
      >
        {number}
      </kbd>
      {reply.text}
      {reply.action && <Footprints className="size-4 shrink-0 max-md:ml-auto" aria-hidden />}
    </button>
  );
}

/** How many letters of `text` are out by now, and a way to let out the rest. All of them at once with reduced motion. */
function useLetters(text: string): { shown: number; finish: () => void } {
  const [shown, setShown] = useState(() => (window.matchMedia("(prefers-reduced-motion: reduce)").matches ? text.length : 0));
  const done = shown >= text.length;

  useEffect(() => {
    if (done) return;
    const start = performance.now();
    let frame = requestAnimationFrame(function step(now) {
      setShown(Math.min(text.length, Math.max(0, Math.floor(((now - start) / 1000) * LETTERS_PER_SECOND))));
      frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [text, done]);

  return { shown, finish: () => setShown(text.length) };
}
