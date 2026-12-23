import { type Exhibit, EXHIBITS, WINGS } from "@/data/museum";
import curation from "@/data/museum-curation.json";
import history from "@/data/museum-history.json";
import type { ArtPart } from "@/data/museum-shots";
import type { RoomId } from "./space";

export interface PullRequest {
  repo: string;
  number: number;
  title: string;
  author: string;
}

/** One step in how a feature came to be. */
export interface Milestone {
  /** As YYYY-MM-DD. */
  date: string;
  title: string;
  text: string;
  /** The work behind it; empty for a release. */
  prs: PullRequest[];
}

export interface History {
  /** Oldest first. */
  milestones: Milestone[];
  /** GitHub logins, whoever did the most first. */
  makers: string[];
}

export const GITHUB = "https://github.com";
export const GITHUB_ORG = `${GITHUB}/music-assistant`;

const HISTORIES: Record<string, History> = history;
const MUSEUM_YEAR = "2026";
const BLOG = "https://www.music-assistant.io/blog/";
/** Screenshots whose name can't be spelled from their file name. */
const PART_NAMES: Record<string, string> = {
  "ariacast-receiver": "AriaCast Receiver",
  "dashie-kiosk": "Dashie Kiosk",
  "filesystem-nfs": "NFS share",
  heos: "HEOS",
  "kion-music": "KION Music",
  "orf-radiothek": "ORF Radiothek",
  somafm: "SomaFM",
  "yandex-music": "Yandex Music",
  yousee: "YouSee Musik",
  "zvuk-music": "Zvuk",
};

/** How an exhibit came to be, and who made it. */
export function historyOf(exhibitId: string): History {
  return HISTORIES[exhibitId];
}

/** The blog post of the release an exhibit came in. */
export function releasePost(exhibitId: string): string | undefined {
  const source = curation.curated.wings.flatMap((wing) => wing.exhibits).find((exhibit) => exhibit.id === exhibitId);
  return source?.evidence.find((url) => url.startsWith(BLOG));
}

/** The exhibits before and after one in its own room, in tour order. */
export function exhibitsBeside(exhibit: Exhibit): { previous?: Exhibit; next?: Exhibit } {
  const room = EXHIBITS.filter((candidate) => candidate.release === exhibit.release);
  const index = room.indexOf(exhibit);
  return { previous: room[index - 1], next: room[index + 1] };
}

/** What to call one screenshot of an artwork, like "Guest search". */
export function partName({ name }: ArtPart): string {
  if (!name) return "Main view";
  const words = name.replace(/-/g, " ");
  return PART_NAMES[name] ?? words[0].toUpperCase() + words.slice(1);
}

/** A room's name on signs and buttons: "Entrance hall", "Spring · 2.8" or "Contributors · 2026". */
export function roomTitle(room: RoomId | "contributors"): string {
  if (room === "contributors") return "Contributors · 2026";
  const wing = WINGS.find((candidate) => candidate.release === room);
  return wing ? `${wing.season.split(" ")[0]} · ${wing.release}` : "Entrance hall";
}

/** "12 February", from a YYYY-MM-DD date. Days outside the museum's year get theirs: "27 September 2025". */
export function dayAndMonth(date: string): string {
  const year = date.startsWith(MUSEUM_YEAR) ? undefined : "numeric";
  return new Date(date).toLocaleDateString("en-GB", { day: "numeric", month: "long", year, timeZone: "UTC" });
}

/** "February", from a YYYY-MM-DD date. */
export function monthName(date: string): string {
  return new Date(date).toLocaleDateString("en-GB", { month: "long", timeZone: "UTC" });
}
