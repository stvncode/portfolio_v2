"use client";

import Image from "next/image";
import { type KeyboardEvent, type ReactNode, useState } from "react";
import {
  countText,
  COUNTED_TO,
  DAYS,
  DISPLAY_TITLES,
  type DisplayId,
  exhibitsBy,
  findPortrait,
  NAMES,
  ordinal,
  PEOPLE,
  type Portrait,
  PORTRAITS,
  sumUpDays,
} from "@/lib/museum/contributor-facts";
import { dayAndMonth, GITHUB, GITHUB_ORG, monthName, roomTitle } from "@/lib/museum/exhibit-facts";
import type { Interest } from "@/lib/museum/interest";
import { EYEBROW, FOCUS, OutLink, PRESS, PrevNext, Section } from "./kit";
import { Panel } from "./panel";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const CONTRIBUTORS_SITE = "https://contributors.music-assistant.io";
/** The skyline drawing's height, in bars' widths. */
const SKYLINE_HEIGHT = 110;
/** Ways in for someone new, as the contributors' site offers them. */
const FIRST_STEPS = [
  { title: "Try the next version early", text: "Run a beta at home and tell the team what breaks." },
  { title: "Help it speak your language", text: "Translating happens in your browser." },
  { title: "Answer a question", text: "Someone on Discord or GitHub is stuck on something you already solved." },
  { title: "Fix a page of the documentation", text: "You don't have to set anything up." },
  { title: "Write some code", text: "Mend a bug, add a music service or polish a page." },
];

interface PortraitPanelProps {
  /** The GitHub login of someone with a portrait. */
  login: string;
  /** Goes to something else in the museum. */
  onOpen: (interest: Interest) => void;
  onClose: () => void;
}

/** Someone's year on Music Assistant: what they had merged, when, and the exhibits they helped make. */
export function PortraitPanel({ login, onOpen, onClose }: PortraitPanelProps) {
  const portrait = findPortrait(login);
  if (!portrait) return null;
  const { rank, merged, repos, first, months } = portrait;
  const exhibits = exhibitsBy(login);
  const visit = (other?: Portrait) => other && { name: `@${other.login}`, onPick: () => onOpen({ kind: "portrait", id: other.login }) };

  return (
    <Panel key={login} label={`@${login}`} onClose={onClose}>
      <Eyebrow />
      <div className="mt-3 flex items-center gap-4">
        <Image
          src={`/museum/portraits/${login}.webp`}
          alt={`The GitHub picture of ${login}`}
          width={96}
          height={96}
          unoptimized
          className="size-24 shrink-0 rounded-2xl ring-1 ring-black/10"
        />
        <div className="min-w-0">
          <h2 className="break-words text-2xl font-bold leading-tight tracking-tight">@{login}</h2>
          <p className="mt-1 text-[15px] text-neutral-600">
            {ordinal(rank)} of {PEOPLE}
          </p>
        </div>
      </div>

      <dl className="mt-6 grid grid-cols-2 gap-2">
        <Fact name="Merged pull requests" value={countText(merged)} />
        <Fact name="First one this year" value={monthName(first)} />
        {repos.map((repo) => (
          <Fact key={repo.name} name={`In the ${repo.name}`} value={countText(repo.merged)} />
        ))}
      </dl>

      <Section title="Month by month">
        <MonthBars months={months} />
      </Section>

      {exhibits.length > 0 && (
        <Section title="Their work in the museum">
          <ul className="mt-3 divide-y divide-black/5 overflow-hidden rounded-2xl bg-white ring-1 ring-black/5">
            {exhibits.map(({ id, title, release }) => (
              <li key={id}>
                <button
                  type="button"
                  onClick={() => onOpen({ kind: "exhibit", id })}
                  className={`flex min-h-11 w-full items-center gap-3 px-4 py-2.5 text-left text-sm transition hover:bg-neutral-50 ${FOCUS} focus-visible:!-outline-offset-2`}
                >
                  <span className="flex-1 font-medium">{title}</span>
                  <span className="shrink-0 text-[13px] text-neutral-500">{roomTitle(release)}</span>
                </button>
              </li>
            ))}
          </ul>
        </Section>
      )}

      <div className="mt-8">
        <OutLink href={`${GITHUB}/${login}`}>See their GitHub profile</OutLink>
      </div>
      <WhatCounts />
      <PrevNext previous={visit(PORTRAITS[rank - 2])} next={visit(PORTRAITS[rank])} />
    </Panel>
  );
}

const DISPLAYS: Record<DisplayId, () => ReactNode> = { names: Names, skyline: Skyline, "empty-frame": EmptyFrame };

/** The panel of one of the contributors' room's other pieces. */
export function DisplayPanel({ id, onClose }: { id: DisplayId; onClose: () => void }) {
  const Display = DISPLAYS[id];
  return (
    <Panel key={id} label={DISPLAY_TITLES[id]} onClose={onClose}>
      <Eyebrow />
      <h2 className="mt-2 text-[28px] font-bold leading-tight tracking-tight">{DISPLAY_TITLES[id]}</h2>
      <Display />
    </Panel>
  );
}

/** Everyone without a portrait, with a box to find someone. */
function Names() {
  const [query, setQuery] = useState("");
  const wanted = query.trim().replace(/^@/, "").toLowerCase();
  const found = NAMES.filter(({ login }) => login.toLowerCase().includes(wanted));
  return (
    <>
      <Lead>
        {PORTRAITS.length} people have a portrait in this room. These are the other {NAMES.length} who had work merged this
        year, and every one of them made Music Assistant a little better.
      </Lead>
      <WhatCounts />
      <input
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        onKeyDown={keepTyping}
        placeholder="Find a name"
        aria-label="Find a name"
        autoComplete="off"
        spellCheck={false}
        // 16 px keeps iPhones from zooming in on it.
        className={`mt-5 h-11 w-full rounded-full bg-white px-4 text-base ring-1 ring-black/15 placeholder:text-neutral-500 ${FOCUS}`}
      />
      <p aria-live="polite" className="mt-2 px-1 text-[13px] text-neutral-500">
        {found.length === 0 ? "Nobody here by that name." : `${found.length} ${found.length === 1 ? "name" : "names"}`}
      </p>
      <ul className="mt-3 grid grid-cols-2 gap-x-4">
        {found.map(({ login, merged }) => (
          <li key={login} className="min-w-0 border-b border-black/5">
            <a
              href={`${GITHUB}/${login}`}
              target="_blank"
              rel="noopener noreferrer"
              title={login}
              aria-label={`${login}, ${merged} merged`}
              className={`flex ${PRESS} items-center gap-2 rounded px-1 text-sm transition hover:bg-black/5 ${FOCUS}`}
            >
              <span className="min-w-0 flex-1 truncate">{login}</span>
              <span className="tabular-nums text-[13px] text-neutral-500">{merged}</span>
            </a>
          </li>
        ))}
      </ul>
    </>
  );
}

/** What the sculpture shows, drawn flat, with its numbers. */
function Skyline() {
  const { total, busiest } = sumUpDays(DAYS);
  const bars = DAYS.map((merged, day) => {
    const height = (merged / busiest.merged) * SKYLINE_HEIGHT;
    return `M${day} ${SKYLINE_HEIGHT}v${-height}h1v${height}z`;
  }).join("");
  return (
    <>
      <Lead>
        One bar for each day of 2026, from 1 January to {dayAndMonth(COUNTED_TO)}. The taller the bar, the more pull requests
        were merged that day.
      </Lead>
      <svg
        viewBox={`0 0 ${DAYS.length} ${SKYLINE_HEIGHT}`}
        role="img"
        aria-label={`Merged pull requests per day. The highest bar is ${busiest.merged}, on ${dayAndMonth(busiest.date)}.`}
        className="mt-5 w-full fill-amber-700"
      >
        <path d={bars} />
      </svg>
      <p aria-hidden className="mt-1 flex justify-between border-t border-black/10 pt-1.5 text-[13px] text-neutral-500">
        <span>January</span>
        <span>{monthName(COUNTED_TO)}</span>
      </p>
      <dl className="mt-5 grid grid-cols-2 gap-2">
        <Fact name="Merged in all" value={countText(total)} />
        <Fact name={`On ${dayAndMonth(busiest.date)}, the busiest day`} value={countText(busiest.merged)} />
      </dl>
      <WhatCounts />
    </>
  );
}

/** An invitation to help out. */
function EmptyFrame() {
  return (
    <>
      <Lead>
        This one is empty on purpose. {PEOPLE} people had work merged this year, and all of them started with a first one. The
        next could be yours.
      </Lead>
      <Section title="A few ways to start">
        <ul className="mt-3 space-y-4">
          {FIRST_STEPS.map(({ title, text }) => (
            <li key={title} className="border-l-2 border-amber-600 pl-4">
              <p className="text-base font-semibold leading-snug">{title}</p>
              <p className="mt-0.5 text-[15px] leading-relaxed text-neutral-700">{text}</p>
            </li>
          ))}
        </ul>
      </Section>
      <div className="mt-7 flex flex-wrap gap-2">
        <OutLink href={CONTRIBUTORS_SITE} main>
          Make a first contribution
        </OutLink>
        <OutLink href={GITHUB_ORG}>See the project on GitHub</OutLink>
      </div>
      <WhatCounts />
    </>
  );
}

/** Merged pull requests per month as a row of bars, each with its number above it. */
function MonthBars({ months }: { months: number[] }) {
  const most = Math.max(...months);
  return (
    <ol className="mt-3 flex gap-1">
      {months.map((merged, month) => (
        <li key={MONTHS[month]} className="flex-1 text-center">
          <span className="sr-only">
            {MONTHS[month]}: {merged}
          </span>
          <span aria-hidden title={`${MONTHS[month]}: ${merged}`} className="block">
            <span className="flex h-24 flex-col justify-end">
              <span className="text-[13px] leading-5 tracking-tighter text-neutral-600">{merged || ""}</span>
              <span className="block min-h-0.5 rounded-t bg-amber-600" style={{ height: `${(merged / most) * 76}px` }} />
            </span>
            <span className="mt-1 block border-t border-black/10 pt-1 text-[13px] text-neutral-500">{MONTHS[month][0]}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}

/** The room's name above a panel's title. */
function Eyebrow() {
  return <p className={`${EYEBROW} flex min-h-7 items-center pr-12`}>{roomTitle("contributors")}</p>;
}

/** The first lines under a panel's title. */
function Lead({ children }: { children: ReactNode }) {
  return <p className="mt-3 text-[15px] leading-relaxed text-neutral-700">{children}</p>;
}

/** One number with its name. */
function Fact({ name, value }: { name: string; value: string }) {
  return (
    <div className="flex flex-col-reverse justify-end rounded-2xl bg-white px-4 py-3 ring-1 ring-black/5">
      <dt className="text-[13px] leading-snug text-neutral-600">{name}</dt>
      <dd className="text-xl font-bold tabular-nums tracking-tight">{value}</dd>
    </div>
  );
}

/** What the numbers in a panel include. */
function WhatCounts() {
  return (
    <p className="mt-5 text-[13px] leading-relaxed text-neutral-500">
      A pull request is a change someone offers to the project. These counts cover the server and the frontend only, up to{" "}
      {dayAndMonth(COUNTED_TO)}.
    </p>
  );
}

/** Keeps typing in the box from walking or opening things. Escape still reaches the page. */
function keepTyping(event: KeyboardEvent) {
  if (event.key !== "Escape") event.stopPropagation();
}
