"use client";

import { ArrowRight, Check, Footprints, Search } from "lucide-react";
import { type ReactNode, useEffect, useRef } from "react";
import { GUIDE_LINES } from "@/data/museum";
import type { Tour, TourEvent } from "@/lib/museum/tour";
import { PRESS } from "./kit";
import { BESIDE_WHEN_LOW } from "./panel";

interface TourBarProps {
  tour: Tour;
  onEvent: (event: TourEvent) => void;
  /** Look at what the stop is about up close. */
  onLookCloser: () => void;
  /** Walk to where the guide is waiting. */
  onCatchUp: () => void;
  onLeave: () => void;
}

const PILL = `inline-flex ${PRESS} items-center justify-center gap-2 rounded-full px-4 py-2 text-sm font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-900 focus-visible:ring-offset-2 motion-reduce:transition-none`;
const MAIN = `${PILL} bg-neutral-900 text-white shadow-sm hover:bg-neutral-700`;
const OTHER = `${PILL} bg-white text-neutral-900 ring-1 ring-black/10 hover:bg-neutral-50`;
const ENTRANCE = "animate-in fade-in slide-in-from-bottom-1 duration-300 motion-reduce:animate-none";
const NEXT_KEYS = ["e", "enter", " "];

/**
 * The guided tour at the bottom of the page: where the guide is taking you, what they say and what they ask.
 * While they talk it takes the keys E, Enter and Space, and 1 to 3 for an answer, before anything else on the page
 * gets them. On the way to a stop every key is the page's.
 */
export function TourBar({ tour, onEvent, onLookCloser, onCatchUp, onLeave }: TourBarProps) {
  const stop = tour.stops[tour.stop];
  const total = tour.stops.length;
  const onTheWay = tour.phase === "walking" || tour.phase === "waiting";
  useTourKeys(tour, onEvent);

  return (
    <section
      aria-label="Guided tour"
      className={`pointer-events-auto absolute inset-x-0 bottom-0 z-30 overflow-y-auto overscroll-contain rounded-t-3xl bg-[#fffdf8]/95 text-neutral-900 shadow-[0_20px_60px_rgba(30,25,15,0.25)] ring-1 ring-black/5 backdrop-blur animate-in fade-in slide-in-from-bottom-4 motion-reduce:animate-none landscape:bottom-4 landscape:mx-auto landscape:w-[640px] landscape:rounded-3xl ${BESIDE_WHEN_LOW}`}
    >
      <div aria-hidden className="h-1 bg-black/5">
        <div
          className="h-full rounded-r-full bg-amber-400 transition-[width] duration-700 motion-reduce:transition-none"
          style={{ width: `${((tour.stop + 1) / total) * 100}%` }}
        />
      </div>
      <div className={`px-5 pt-2 md:px-6 ${onTheWay ? "pb-4" : "pb-5"}`}>
        <div className="flex items-center gap-3 font-mono text-[11px] uppercase tracking-[0.14em] text-neutral-500">
          <span className="font-semibold text-neutral-900">Jules</span>
          <span className="flex-1 tabular-nums">
            Stop {tour.stop + 1} of {total}
          </span>
          <button
            type="button"
            onClick={onLeave}
            className={`-mr-2 ${PRESS} rounded-full px-2 font-sans text-[13px] normal-case tracking-normal text-neutral-600 underline-offset-4 transition hover:text-neutral-900 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-900`}
          >
            Leave the tour
          </button>
        </div>
        <div className={onTheWay ? "flex items-center gap-4" : undefined}>
          <div aria-live="polite" className={onTheWay ? "min-w-0 flex-1" : "md:min-h-20 portrait:min-h-32"}>
            {said(tour)}
          </div>
          <div className={`flex flex-wrap items-center gap-2 ${onTheWay ? "" : "mt-4"}`}>
            {tour.phase === "walking" && (
              <button type="button" className={OTHER} onClick={() => onEvent({ type: "skip" })}>
                Skip this one
              </button>
            )}
            {tour.phase === "waiting" && (
              <button type="button" className={MAIN} onClick={onCatchUp}>
                <Footprints className="size-4" aria-hidden />
                Take me there
              </button>
            )}
            {tour.phase === "asking" && <Answers tour={tour} onEvent={onEvent} />}
            {(tour.phase === "talking" || tour.phase === "answered") && (
              <>
                <button type="button" className={MAIN} onClick={() => onEvent({ type: "next" })}>
                  Next
                  <ArrowRight className="size-4" aria-hidden />
                  <KeyCap dark>E</KeyCap>
                </button>
                {tour.phase === "talking" && stop.sight && (
                  <button type="button" className={OTHER} onClick={onLookCloser}>
                    <Search className="size-4" aria-hidden />
                    Look closer
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

/** What the bar says in the tour's phase: directions, a line, a question or the reply to your answer. */
function said({ stops, stop, phase, line, answer }: Tour): ReactNode {
  const { title, says, question } = stops[stop];
  const picked = answer === null ? undefined : question?.answers[answer];
  switch (phase) {
    case "walking":
      return (
        <Words key={phase} eyebrow={GUIDE_LINES.thisWay}>
          Follow Jules to <strong className="font-semibold">{title}</strong>
        </Words>
      );
    case "waiting":
      return (
        <Words key={phase}>
          Jules is waiting at <strong className="font-semibold">{title}</strong>
        </Words>
      );
    case "talking":
      return (
        <Words key={line} eyebrow={title}>
          {says[line]}
        </Words>
      );
    case "asking":
      return (
        <Words key={phase} eyebrow="A question for you">
          {question?.ask}
        </Words>
      );
    case "answered":
      return (
        <Words key={phase} eyebrow={picked?.right ? "That's right" : "Not quite"} right={picked?.right}>
          {picked?.reply}
        </Words>
      );
  }
}

/** A line of text under a small heading. */
function Words({ eyebrow, right, children }: { eyebrow?: string; right?: boolean; children: ReactNode }) {
  return (
    <div className={`mt-1 ${ENTRANCE}`}>
      {eyebrow && (
        <p className={`flex items-center gap-1.5 text-[13px] font-medium ${right ? "text-emerald-700" : "text-neutral-500"}`}>
          {right && <Check className="size-4" aria-hidden />}
          {eyebrow}
        </p>
      )}
      <p className="mt-0.5 text-[17px] leading-relaxed">{children}</p>
    </div>
  );
}

/** The answers to a stop's question, numbered like the keys that pick them. */
function Answers({ tour, onEvent }: Pick<TourBarProps, "tour" | "onEvent">) {
  return (
    <ol className="grid w-full gap-2">
      {tour.stops[tour.stop].question?.answers.map((answer, index) => (
        <li key={answer.text}>
          <button
            type="button"
            className={`${OTHER} w-full !justify-start text-left`}
            onClick={() => onEvent({ type: "answer", index })}
          >
            <KeyCap>{index + 1}</KeyCap>
            {answer.text}
          </button>
        </li>
      ))}
    </ol>
  );
}

/** The key that does the same as a button. Hidden on touch screens. */
function KeyCap({ dark, children }: { dark?: boolean; children: ReactNode }) {
  return (
    <kbd
      aria-hidden
      className={`grid size-5 shrink-0 place-items-center rounded-md font-mono text-[11px] [@media(pointer:coarse)]:hidden ${dark ? "bg-white/20 text-white" : "bg-neutral-100 text-neutral-700 ring-1 ring-black/10"}`}
    >
      {children}
    </kbd>
  );
}

/** Next and the answers on the keyboard, while the guide is talking to you. */
function useTourKeys(tour: Tour, onEvent: (event: TourEvent) => void) {
  const latest = useRef({ tour, onEvent });
  latest.current = { tour, onEvent };

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      const { tour, onEvent } = latest.current;
      if (tour.phase === "walking" || tour.phase === "waiting") return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const key = event.key.toLowerCase();
      const isNext = NEXT_KEYS.includes(key);
      const answers = tour.phase === "asking" ? (tour.stops[tour.stop].question?.answers.length ?? 0) : 0;
      const answer = Number(key) - 1;
      const isAnswer = key !== " " && answer >= 0 && answer < answers;
      if (!isNext && !isAnswer) return;
      event.stopPropagation();
      // Enter and Space still press the button that has the focus.
      const presses = key !== "e" && isNext && event.target instanceof Element && event.target.closest("button, a");
      if (presses && !event.repeat) return;
      event.preventDefault();
      if (event.repeat) return;
      onEvent(isAnswer ? { type: "answer", index: answer } : { type: "next" });
    }
    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, []);
}
