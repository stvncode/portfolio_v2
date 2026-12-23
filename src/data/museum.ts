import curation from "./museum-curation.json";
import { type Artwork, SHOTS } from "./museum-shots";

export const RELEASES = ["2.8", "2.9", "2.10", "2.11"] as const;
export type Release = (typeof RELEASES)[number];

export const EXHIBIT_FORMS = ["painting", "sculpture", "centerpiece", "mona-lisa"] as const;
export type ExhibitForm = (typeof EXHIBIT_FORMS)[number];

export interface Exhibit {
  id: string;
  release: Release;
  title: string;
  form: ExhibitForm;
  /** Where it hangs or stands, in the curator's words. */
  placement: string;
  /** The one line on the plaque. */
  plaque: string;
  story: string;
  /** What the guide says in front of it. */
  tourLine: string;
  /** What the 3D piece should look like: sculptures and centerpieces only. */
  sculptureIdea?: string;
  /** The screenshots on the canvas. Null for 3D pieces and for paintings not captured yet. */
  artwork: Artwork | null;
}

/** One release, one season, one wing of the museum. */
export interface Wing {
  release: Release;
  season: string;
  name: string;
  /** The curator's notes on how the wing should feel. */
  mood: string;
  introPlaque: string;
  /** In tour order. */
  exhibits: Exhibit[];
}

type WingSource = (typeof curation.curated.wings)[number];
type ExhibitSource = WingSource["exhibits"][number];

export const MUSEUM_TITLE: string = curation.curated.title;

export const WINGS: Wing[] = curation.curated.wings.map(toWing);

/** Every exhibit, wing by wing, in tour order. */
export const EXHIBITS: Exhibit[] = WINGS.flatMap((wing) => wing.exhibits);

export const EXHIBIT_IDS: string[] = EXHIBITS.map((exhibit) => exhibit.id);

/** The star of the collection, at the end of the last wing. */
export const MONA_LISA_ID: string = curation.curated.monaLisa.id;

/** What the guide says outside the stops. */
export const GUIDE_LINES = {
  /** The first line of a tour through the whole year. */
  welcome: "Welcome! I'm Jules. This is a year of Music Assistant, one season per wing.",
  thisWay: "This way!",
  /** The last line of a tour through the whole year. */
  goodbye: "And that's the year. Thanks for coming along, and see you next season!",
  /** The last line of a tour of a single room. */
  roomGoodbye: "And that's this room. Thanks for coming along. Have a good look around!",
};

export function findExhibit(id: string | null): Exhibit | undefined {
  return EXHIBITS.find((exhibit) => exhibit.id === id);
}

validate();

/** Checks the content once at load: unique ids and a real Mona Lisa. */
function validate() {
  const seen = new Set<string>();
  for (const id of EXHIBIT_IDS) {
    if (seen.has(id)) throw new Error(`Museum exhibit "${id}" is listed twice`);
    seen.add(id);
  }
  if (findExhibit(MONA_LISA_ID)?.form !== "mona-lisa") {
    throw new Error(`Museum Mona Lisa "${MONA_LISA_ID}" is not a mona-lisa exhibit`);
  }
}

/** A wing from the curation JSON, with its strings narrowed. */
function toWing(source: WingSource): Wing {
  const release = oneOf(RELEASES, source.release, "release");
  return {
    release,
    season: source.season,
    name: source.name,
    mood: source.mood,
    introPlaque: source.introPlaque,
    exhibits: source.exhibits.map((exhibit) => toExhibit(exhibit, release)),
  };
}

/** An exhibit from the curation JSON, joined with its shots. */
function toExhibit(source: ExhibitSource, release: Release): Exhibit {
  const form = oneOf(EXHIBIT_FORMS, source.form, "exhibit form");
  const flat = form === "painting" || form === "mona-lisa";
  return {
    id: source.id,
    release,
    title: source.title,
    form,
    placement: source.placement,
    plaque: source.plaque,
    story: source.story,
    tourLine: source.tourLine,
    sculptureIdea: source.capture.sculptureIdea,
    artwork: flat ? (SHOTS[source.id] ?? null) : null,
  };
}

/** `value` as one of `allowed`, or a throw naming what it was meant to be. */
function oneOf<T extends string>(allowed: readonly T[], value: string, what: string): T {
  if (!(allowed as readonly string[]).includes(value)) throw new Error(`Unknown museum ${what} "${value}"`);
  return value as T;
}
