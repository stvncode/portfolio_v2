"use client";

import { Maximize2 } from "lucide-react";
import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { type Exhibit, findExhibit } from "@/data/museum";
import type { ArtPart } from "@/data/museum-shots";
import { findPortrait } from "@/lib/museum/contributor-facts";
import {
  dayAndMonth,
  exhibitsBeside,
  GITHUB,
  GITHUB_ORG,
  historyOf,
  type Milestone,
  partName,
  type PullRequest,
  releasePost,
  roomTitle,
} from "@/lib/museum/exhibit-facts";
import type { Interest } from "@/lib/museum/interest";
import { BUTTON, EYEBROW, FOCUS, OutLink, PRESS, PrevNext, Section } from "./kit";
import { Lightbox } from "./lightbox";
import { Panel } from "./panel";

interface ExhibitPanelProps {
  id: string;
  /** The screenshot the camera is on, as an index into the artwork's parts; null for the whole frame. */
  part: number | null;
  onPart: (part: number | null) => void;
  /** Goes to something else in the museum. */
  onOpen: (interest: Interest) => void;
  onClose: () => void;
}

/** The story of one exhibit: its screenshots, how it came to be and who made it. */
export function ExhibitPanel({ id, part, onPart, onOpen, onClose }: ExhibitPanelProps) {
  const exhibit = findExhibit(id);
  const [enlarged, setEnlarged] = useState(false);
  if (!exhibit) return null;
  const { milestones, makers } = historyOf(id);
  const { previous, next } = exhibitsBeside(exhibit);
  const parts = exhibit.artwork?.parts ?? [];
  const post = releasePost(id);
  const visit = (other?: Exhibit) => other && { name: other.title, onPick: () => onOpen({ kind: "exhibit", id: other.id }) };

  return (
    <Panel key={id} label={exhibit.title} onClose={onClose}>
      <p className={`${EYEBROW} flex min-h-7 items-center pr-12`}>{roomTitle(exhibit.release)}</p>
      <h2 className="mt-2 text-[28px] font-bold leading-tight tracking-tight">{exhibit.title}</h2>
      <p className="mt-2 text-[15px] italic leading-relaxed text-neutral-600">{exhibit.plaque}</p>
      <p className="mt-4 text-[15px] leading-relaxed text-neutral-700">{exhibit.story}</p>

      {parts.length > 1 && <Thumbnails parts={parts} part={part} onPart={onPart} />}
      {parts.length > 0 && (
        <button type="button" onClick={() => setEnlarged(true)} className={`${BUTTON} mt-4`}>
          <Maximize2 className="size-4" aria-hidden />
          See it full size
        </button>
      )}

      <Section title="How it came to be">
        <ol className="mt-4">
          {milestones.map((milestone) => (
            <TimelineEntry key={milestone.title} milestone={milestone} />
          ))}
        </ol>
      </Section>

      <Section title="Made by">
        <ul className="mt-3 flex flex-wrap gap-2">
          {makers.map((login) => (
            <li key={login}>
              <Maker login={login} onOpen={onOpen} />
            </li>
          ))}
        </ul>
      </Section>

      {post && (
        <div className="mt-8">
          <OutLink href={post}>Read the {exhibit.release} release post</OutLink>
        </div>
      )}
      <PrevNext previous={visit(previous)} next={visit(next)} />

      {enlarged && <Lightbox title={exhibit.title} parts={parts} start={part ?? 0} onClose={() => setEnlarged(false)} />}
    </Panel>
  );
}

/** The screenshots in a row, the one the camera is on marked. The left and right arrow keys step through them. */
function Thumbnails({ parts, part, onPart }: { parts: ArtPart[]; part: number | null; onPart: (part: number | null) => void }) {
  const row = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
      if (!step || event.altKey || event.ctrlKey || event.metaKey) return;
      // The whole piece comes before the first screenshot, and the ends meet.
      const count = parts.length + 1;
      const index = ((part ?? -1) + 1 + step + count) % count;
      onPart(index === 0 ? null : index - 1);
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [parts, part, onPart]);

  useEffect(() => {
    const current = row.current?.querySelector<HTMLElement>("[aria-pressed=true]");
    if (row.current && current) row.current.scrollLeft = current.offsetLeft - (row.current.clientWidth - current.offsetWidth) / 2;
  }, [part]);

  const frame = (current: boolean) =>
    `h-16 shrink-0 overflow-hidden rounded-xl transition [@media(pointer:coarse)]:min-w-11 ${FOCUS} ${current ? "ring-[3px] ring-amber-600" : "ring-1 ring-black/10 hover:ring-black/30"}`;
  return (
    <div className="mt-5">
      <div ref={row} role="group" aria-label="Screenshots" className="relative -mx-6 flex gap-2.5 overflow-x-auto px-6 py-1.5">
        <button
          type="button"
          aria-pressed={part === null}
          onClick={() => onPart(null)}
          className={`${frame(part === null)} w-20 bg-white px-2 text-[13px] font-medium leading-tight`}
        >
          Whole piece
        </button>
        {parts.map((shot, index) => (
          <button
            key={shot.src}
            type="button"
            aria-pressed={part === index}
            aria-label={partName(shot)}
            title={partName(shot)}
            onClick={() => onPart(index)}
            className={frame(part === index)}
          >
            <Image
              src={shot.srcSmall}
              alt=""
              width={Math.round((64 * shot.width) / shot.height)}
              height={64}
              className="h-full w-auto min-w-full max-w-none object-cover"
            />
          </button>
        ))}
      </div>
      <p aria-live="polite" className="mt-1.5 text-[13px] text-neutral-500">
        {part === null ? "The whole piece" : `${partName(parts[part])}, ${part + 1} of ${parts.length}`}
      </p>
    </div>
  );
}

/** One step of the history on its line. The day it was released stands out. */
function TimelineEntry({ milestone: { date, title, text, prs } }: { milestone: Milestone }) {
  const release = prs.length === 0;
  return (
    <li className="group relative pb-7 pl-7 last:pb-0">
      <span aria-hidden className="absolute bottom-0 left-[5px] top-2 w-0.5 bg-amber-700/20 group-last:hidden" />
      <span
        aria-hidden
        className={`absolute left-0 top-1 size-3 rounded-full ring-4 ring-[#fffdf8] ${release ? "bg-amber-600" : "border-2 border-amber-600 bg-[#fffdf8]"}`}
      />
      <time dateTime={date} className="block text-[13px] font-medium leading-5 text-amber-800">
        {dayAndMonth(date)}
      </time>
      <h4 className="mt-0.5 text-base font-semibold leading-snug">{title}</h4>
      <p className="mt-1 text-[15px] leading-relaxed text-neutral-700">{text}</p>
      {!release && (
        <ul className="mt-2 flex flex-wrap gap-1.5">
          {prs.map((pr) => (
            <li key={`${pr.repo}-${pr.number}`}>
              <PullRequestLink pr={pr} />
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

/** "server #3150", with the title on hover and for screen readers. */
function PullRequestLink({ pr }: { pr: PullRequest }) {
  const name = `${pr.repo} #${pr.number}`;
  return (
    <a
      href={`${GITHUB_ORG}/${pr.repo}/pull/${pr.number}`}
      target="_blank"
      rel="noopener noreferrer"
      title={pr.title}
      aria-label={`${name}: ${pr.title}`}
      className={`inline-flex items-center rounded-full bg-black/[0.04] px-2.5 py-1 text-[13px] tabular-nums text-neutral-600 transition hover:bg-black/10 hover:text-neutral-900 [@media(pointer:coarse)]:min-h-11 [@media(pointer:coarse)]:px-3.5 ${FOCUS}`}
    >
      {name}
    </a>
  );
}

/** Someone who worked on it: opens their portrait, or GitHub for who doesn't have one. */
function Maker({ login, onOpen }: { login: string; onOpen: (interest: Interest) => void }) {
  const look = `inline-flex ${PRESS} items-center gap-2 rounded-full bg-white py-1 pl-1 pr-3.5 text-sm font-medium ring-1 ring-black/10 transition hover:bg-neutral-50 ${FOCUS}`;
  const face = (
    <>
      <Image src={`/museum/portraits/${login}@96.webp`} alt="" width={32} height={32} unoptimized className="size-8 rounded-full" />@{login}
    </>
  );
  if (findPortrait(login)) {
    return (
      <button type="button" onClick={() => onOpen({ kind: "portrait", id: login })} title="See their portrait" className={look}>
        {face}
      </button>
    );
  }
  return (
    <a href={`${GITHUB}/${login}`} target="_blank" rel="noopener noreferrer" title="See their GitHub profile" className={look}>
      {face}
    </a>
  );
}
