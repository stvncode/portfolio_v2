import { type Exhibit, EXHIBITS } from "@/data/museum";
import contributors from "@/data/museum-contributors.json";
import { historyOf } from "./exhibit-facts";
import type { Interest } from "./interest";

/** Someone with a portrait in the contributors' room. */
export interface Portrait {
  login: string;
  /** Their place among everyone, 1 for the most merged pull requests. */
  rank: number;
  merged: number;
  /** Merged pull requests per repository, most first. */
  repos: { name: string; merged: number }[];
  /** The day of their first merged pull request this year, as YYYY-MM-DD. */
  first: string;
  /** Merged pull requests per month, January first. */
  months: number[];
}

export type DisplayId = Extract<Interest, { kind: "display" }>["id"];

const DAY_MS = 86_400_000;

/** Everyone with a portrait, by rank. */
export const PORTRAITS: Portrait[] = contributors.framed.map((person, index) => ({
  login: person.login,
  rank: index + 1,
  merged: person.merged,
  repos: person.repos.map(([name, merged]) => ({ name: String(name), merged: Number(merged) })),
  first: person.first,
  months: person.months,
}));

/** Everyone else who had a pull request merged, most first. */
export const NAMES: { login: string; merged: number }[] = contributors.others.map(([login, merged]) => ({
  login: String(login),
  merged: Number(merged),
}));

/** How many people had a pull request merged this year. */
export const PEOPLE = PORTRAITS.length + NAMES.length;

/** The last day that is counted, as YYYY-MM-DD. */
export const COUNTED_TO: string = contributors.to;

/** Merged pull requests on each day of the year so far, 1 January first. */
export const DAYS: number[] = contributors.days;

export const DISPLAY_TITLES: Record<DisplayId, string> = {
  names: "The Orchestra",
  skyline: "A year of building",
  "empty-frame": "The empty frame",
};

export function findPortrait(login: string): Portrait | undefined {
  return PORTRAITS.find((portrait) => portrait.login === login);
}

/** The exhibits someone helped make, in the curation's order. */
export function exhibitsBy(login: string): Exhibit[] {
  return EXHIBITS.filter((exhibit) => historyOf(exhibit.id).makers.includes(login));
}

/** The total and the busiest day of a run of days that starts on `from` (YYYY-MM-DD). */
export function sumUpDays(days: number[], from: string = contributors.from) {
  const most = Math.max(...days);
  const date = new Date(Date.parse(from) + days.indexOf(most) * DAY_MS).toISOString().slice(0, 10);
  return { total: days.reduce((sum, count) => sum + count, 0), busiest: { date, merged: most } };
}

/** "1st", "2nd", "3rd", "4th", "11th". */
export function ordinal(n: number): string {
  const teen = n % 100 >= 11 && n % 100 <= 13;
  return `${n}${(!teen && ["th", "st", "nd", "rd"][n % 10]) || "th"}`;
}

/** A count with its thousands apart: "3,227". */
export function countText(n: number): string {
  return n.toLocaleString("en-GB");
}
