// Builds src/data/museum-shots.ts from the screenshots in public/museum/shots/<release>/.
// Files are named <id>.webp or <id>--<part>.webp. Larger ones get a <name>@1k.webp sibling, made here when it is missing.
import { closeSync, existsSync, fstatSync, openSync, readFileSync, readdirSync, readSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const SHOTS_DIR = join(ROOT, "public/museum/shots");
const CURATION = join(ROOT, "src/data/museum-curation.json");
const OUTPUT = join(ROOT, "src/data/museum-shots.ts");
const PART_SEPARATOR = "--";
const SMALL_SUFFIX = "@1k";
/** The long side of a small variant, in pixels. */
const SMALL_SIZE = 1024;
/** High enough to keep the small text in the screenshots clean. */
const SMALL_QUALITY = 90;
const HEADER_BYTES = 30;
const FLAT_FORMS = ["painting", "mona-lisa"];

const paintings = readPaintings();
await addSmallVariants(readShots());
const files = readShots();
const shots = buildShots(files, paintings);
writeFileSync(OUTPUT, render(shots));
reportMissing(shots, paintings);
console.log(`Wrote ${OUTPUT.slice(ROOT.length)}: ${Object.keys(shots).length} artworks from ${files.length} files.`);

/** Paintings in the curation, in tour order, as a map of id to release. */
function readPaintings() {
  const curation = JSON.parse(readFileSync(CURATION, "utf8"));
  const result = new Map();
  for (const wing of curation.curated.wings) {
    for (const exhibit of wing.exhibits) {
      if (FLAT_FORMS.includes(exhibit.form)) result.set(exhibit.id, wing.release);
    }
  }
  return result;
}

/** Every readable WebP under the shots folder, with its size. */
function readShots() {
  if (!existsSync(SHOTS_DIR)) return [];
  const result = [];
  for (const release of readdirSync(SHOTS_DIR, { withFileTypes: true })) {
    if (!release.isDirectory()) continue;
    for (const fileName of readdirSync(join(SHOTS_DIR, release.name)).sort()) {
      if (!fileName.endsWith(".webp")) continue;
      const size = webpSize(join(SHOTS_DIR, release.name, fileName));
      if (!size) {
        console.warn(`Skipped ${release.name}/${fileName}: not a complete WebP file yet.`);
        continue;
      }
      result.push({ release: release.name, fileName, ...parseName(fileName), ...size });
    }
  }
  return result;
}

/** Writes the small variant of every larger shot that has none yet. */
async function addSmallVariants(files) {
  for (const { release, fileName, small, width, height } of files) {
    if (small || Math.max(width, height) <= SMALL_SIZE) continue;
    const source = join(SHOTS_DIR, release, fileName);
    const target = source.replace(/\.webp$/, `${SMALL_SUFFIX}.webp`);
    if (existsSync(target)) continue;
    await sharp(source)
      .resize(SMALL_SIZE, SMALL_SIZE, { fit: "inside" })
      .webp({ quality: SMALL_QUALITY, smartSubsample: true })
      .toFile(target);
    console.log(`Made ${target.slice(ROOT.length)}.`);
  }
}

/** Groups files into artworks keyed by exhibit id, in tour order. */
function buildShots(files, paintings) {
  const groups = new Map();
  for (const file of files) {
    const release = paintings.get(file.id);
    if (!release) {
      console.warn(`Skipped ${file.release}/${file.fileName}: "${file.id}" is not a painting in the curation.`);
      continue;
    }
    if (release !== file.release) {
      console.warn(`Skipped ${file.release}/${file.fileName}: "${file.id}" belongs in ${release}/.`);
      continue;
    }
    const parts = groups.get(file.id) ?? new Map();
    groups.set(file.id, parts);
    const entry = parts.get(file.part) ?? {};
    entry[file.small ? "small" : "full"] = file;
    parts.set(file.part, entry);
  }

  const shots = {};
  for (const id of paintings.keys()) {
    const entries = groups.get(id);
    if (!entries) continue;
    const parts = [];
    for (const [name, { full, small }] of entries) {
      if (!full) {
        console.warn(`Skipped ${small.release}/${small.fileName}: no full-size file next to it.`);
        continue;
      }
      parts.push({
        name,
        src: urlOf(full),
        srcSmall: urlOf(small ?? full),
        width: full.width,
        height: full.height,
      });
    }
    if (parts.length === 0) continue;
    parts.sort(byPartName);
    shots[id] = { layout: layoutOf(parts), parts };
  }
  return shots;
}

/** Warns about every painting that has no shot yet. */
function reportMissing(shots, paintings) {
  for (const [id, release] of paintings) {
    if (!shots[id]) console.warn(`No shot for ${release}/${id}: it shows a placeholder canvas.`);
  }
}

/** Width and height from a WebP header, or null when the file is not a whole WebP (still being written, say). */
function webpSize(path) {
  const header = Buffer.alloc(HEADER_BYTES);
  const file = openSync(path, "r");
  try {
    const read = readSync(file, header, 0, HEADER_BYTES, 0);
    if (read < HEADER_BYTES) return null;
    if (header.toString("ascii", 0, 4) !== "RIFF" || header.toString("ascii", 8, 12) !== "WEBP") return null;
    // The RIFF size covers everything after its first 8 bytes, so a shorter file is still being written.
    if (fstatSync(file).size < header.readUInt32LE(4) + 8) return null;
    return chunkSize(header);
  } finally {
    closeSync(file);
  }
}

/** Reads the canvas size from the first chunk: lossy, lossless or extended. */
function chunkSize(header) {
  switch (header.toString("ascii", 12, 16)) {
    case "VP8 ":
      return { width: header.readUInt16LE(26) & 0x3fff, height: header.readUInt16LE(28) & 0x3fff };
    case "VP8L": {
      const bits = header.readUInt32LE(21);
      return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
    }
    case "VP8X":
      return { width: header.readUIntLE(24, 3) + 1, height: header.readUIntLE(27, 3) + 1 };
    default:
      return null;
  }
}

/** Splits `<id>[--<part>][@1k].webp` into its pieces. */
function parseName(fileName) {
  let name = fileName.slice(0, -".webp".length);
  const small = name.endsWith(SMALL_SUFFIX);
  if (small) name = name.slice(0, -SMALL_SUFFIX.length);
  const split = name.indexOf(PART_SEPARATOR);
  if (split < 0) return { id: name, part: null, small };
  return { id: name.slice(0, split), part: name.slice(split + PART_SEPARATOR.length), small };
}

/**
 * How the parts hang in one frame: one shot is single, a main shot with portrait
 * phone shots is inset, four or more parts are a grid, and two or three are a row.
 */
function layoutOf(parts) {
  if (parts.length === 1) return "single";
  const [main, ...rest] = parts;
  const portrait = (part) => part.height > part.width;
  if (main.name === null && !portrait(main) && rest.every(portrait)) return "inset";
  return parts.length > 3 ? "grid" : "row";
}

/** The main shot first, then parts by name, with numbers in numeric order. */
function byPartName(a, b) {
  if (a.name === b.name) return 0;
  if (a.name === null) return -1;
  if (b.name === null) return 1;
  return a.name.localeCompare(b.name, "en", { numeric: true });
}

/** Public URL of a shot file. */
function urlOf(file) {
  return `/museum/shots/${file.release}/${file.fileName}`;
}

/** Source of the generated module. */
function render(shots) {
  return `// Generated by scripts/museum-shots.mjs from public/museum/shots. Run \`npm run museum:shots\` instead of editing.

export type ArtLayout = "single" | "row" | "inset" | "grid";

export interface ArtPart {
  /** The \`<part>\` in \`<id>--<part>.webp\`, or null for the main shot. */
  name: string | null;
  src: string;
  /** The ${SMALL_SUFFIX} variant, or \`src\` when that is no larger. */
  srcSmall: string;
  width: number;
  height: number;
}

export interface Artwork {
  layout: ArtLayout;
  parts: ArtPart[];
}

/** The captured screenshots of each painting, keyed by exhibit id. Paintings without shots are missing. */
export const SHOTS: Record<string, Artwork> = ${JSON.stringify(shots, null, 2)};
`;
}
