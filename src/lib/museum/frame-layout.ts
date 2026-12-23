import type { ArtPart, Artwork } from "@/data/museum-shots";

/** A rectangle in a frame, in metres from the frame's middle: x to the right, y up. */
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Where one screenshot sits in its frame. */
export interface PartRect extends Box {
  /** The part's name in the shots manifest; null is the main shot. */
  name: string | null;
  /** Laid over the main shot, like a phone held up to the screen. */
  inset: boolean;
}

export interface FrameLayout {
  /** The passe-partout's window inside the gilt moulding and the mat border. */
  window: { w: number; h: number };
  parts: PartRect[];
}

/** Width of the gilt moulding all round. */
export const MOULDING = 0.12;
/** The passe-partout border, as a share of the frame's shorter side. */
export const MAT = 0.06;
/** Space between the shots of a row. */
export const ROW_GAP = 0.12;
export const GRID_GAP = 0.06;
/** An inset's height, as a share of the main shot's. */
export const INSET_HEIGHT = 0.35;
/** A portrait's moulding and the space over its lettering, as shares of its frame's width: portraits come in all sizes. */
const PORTRAIT_MOULDING = 0.08;
const PORTRAIT_GAP = 0.02;
/** How far insets stay in from the main shot's lower right corner, as a share of its height. */
const INSET_MARGIN = 0.05;

/**
 * Lays an artwork's screenshots out in a frame of outer `size` (width, height).
 * Without an artwork, one placeholder part fills the window.
 */
export function layoutFrame(artwork: Artwork | null, size: [number, number]): FrameLayout {
  const [width, height] = size;
  const border = MOULDING + MAT * Math.min(width, height);
  const window = { w: width - border * 2, h: height - border * 2 };
  if (!artwork) return { window, parts: [{ name: null, x: 0, y: 0, w: window.w, h: window.h, inset: false }] };
  const { layout, parts } = artwork;
  switch (layout) {
    case "single":
      return { window, parts: [contain(parts[0], window.w, window.h, 0, 0)] };
    case "row":
      return { window, parts: row(parts, window.w, window.h) };
    case "inset":
      return { window, parts: inset(parts, window.w, window.h) };
    case "grid":
      return { window, parts: grid(parts, window.w, window.h) };
  }
}

/**
 * Lays a portrait out in a frame of outer `size` (width, height), taller than wide: a square picture at the top and the
 * strip of passe-partout below it for the name.
 */
export function layoutPortrait([width, height]: [number, number]): { moulding: number; picture: Box; lettering: Box } {
  const moulding = width * PORTRAIT_MOULDING;
  const border = moulding + MAT * width;
  const side = width - border * 2;
  const gap = width * PORTRAIT_GAP;
  const strip = height - border * 2 - side - gap;
  return {
    moulding,
    picture: { x: 0, y: (height - side) / 2 - border, w: side, h: side },
    lettering: { x: 0, y: (strip - height) / 2 + border, w: side, h: strip },
  };
}

/** The part at its own aspect ratio, as large as fits a `w` by `h` box centred at (x, y). */
function contain(part: ArtPart, w: number, h: number, x: number, y: number): PartRect {
  const aspect = part.width / part.height;
  const fitW = Math.min(w, h * aspect);
  return { name: part.name, x, y, w: fitW, h: fitW / aspect, inset: false };
}

/** Side by side at one height, centred. */
function row(parts: ArtPart[], w: number, h: number): PartRect[] {
  const aspects = parts.map((part) => part.width / part.height);
  const total = aspects.reduce((sum, aspect) => sum + aspect, 0);
  const partH = Math.min(h, (w - ROW_GAP * (parts.length - 1)) / total);
  let left = -(partH * total + ROW_GAP * (parts.length - 1)) / 2;
  return parts.map((part, index) => {
    const partW = partH * aspects[index];
    const rect = { name: part.name, x: left + partW / 2, y: 0, w: partW, h: partH, inset: false };
    left += partW + ROW_GAP;
    return rect;
  });
}

/** The main shot as large as fits, the rest in a row over its lower right corner. */
function inset(parts: ArtPart[], w: number, h: number): PartRect[] {
  const [main, ...rest] = parts;
  const back = contain(main, w, h, 0, 0);
  const insetH = back.h * INSET_HEIGHT;
  const margin = back.h * INSET_MARGIN;
  let right = back.w / 2 - margin;
  const bottom = -back.h / 2 + margin;
  const fronts = rest
    .slice()
    .reverse()
    .map((part) => {
      const insetW = (insetH * part.width) / part.height;
      const rect = { name: part.name, x: right - insetW / 2, y: bottom + insetH / 2, w: insetW, h: insetH, inset: true };
      right -= insetW + margin;
      return rect;
    })
    .reverse();
  return [back, ...fronts];
}

/** Equal cells in as many columns as makes them largest, filled row by row; the last row is centred. */
function grid(parts: ArtPart[], w: number, h: number): PartRect[] {
  const aspect = parts[0].width / parts[0].height;
  let best = { columns: 1, cellW: 0 };
  for (let columns = 1; columns <= parts.length; columns += 1) {
    const rows = Math.ceil(parts.length / columns);
    const cellW = Math.min((w - GRID_GAP * (columns - 1)) / columns, ((h - GRID_GAP * (rows - 1)) / rows) * aspect);
    if (cellW > best.cellW) best = { columns, cellW };
  }
  const { columns, cellW } = best;
  const cellH = cellW / aspect;
  const rows = Math.ceil(parts.length / columns);
  const top = ((cellH + GRID_GAP) * rows - GRID_GAP) / 2;
  return parts.map((part, index) => {
    const rowIndex = Math.floor(index / columns);
    const inRow = Math.min(columns, parts.length - rowIndex * columns);
    const left = -((cellW + GRID_GAP) * inRow - GRID_GAP) / 2;
    const x = left + (index % columns) * (cellW + GRID_GAP) + cellW / 2;
    const y = top - rowIndex * (cellH + GRID_GAP) - cellH / 2;
    return contain(part, cellW, cellH, x, y);
  });
}
