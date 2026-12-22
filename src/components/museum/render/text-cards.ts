import * as THREE from "three";
import { EXHIBITS, WINGS } from "@/data/museum";
import { FINISHES, LABEL, labelName, MATERIALS, WALL_TEXT, wallTextName } from "@/lib/museum/plan";
import type { RoomId } from "@/lib/museum/space";

/** A baked card's material is named this prefix plus the card's mesh name. */
export const TEXT_PREFIX = "text:";

/** Pixels per metre: labels are read up close, the wall text from across the room. */
const LABEL_DENSITY = 2560;
const WALL_DENSITY = 465;
/** Warm white card stock. */
const CARD = "#ece7dc";
const INK = "#26231f";
const MUTED = "#6b655c";
/** Vinyl lettering on the wing's paint: white on dark paint, ink on light paint brighter than this luminance. */
const LETTERING = "#fbf8f1";
const LIGHT_PAINT = 0.2;

/** Lines of text, each drawn at `size` pixels, left-aligned from `x`, wrapped to `width`. */
interface Block {
  text: string;
  size: number;
  weight: number;
  color: string;
  /** Extra space above, in multiples of `size`. */
  gap?: number;
}

/**
 * The text printed on a baked card in `room`, by the card material's name: an exhibit's label or the wing's wall
 * text, which is clear around its letters. Null for any other material. The texture redraws once the page's font
 * has loaded.
 */
export function textCardTexture(materialName: string, room: RoomId, anisotropy: number): THREE.CanvasTexture | null {
  const card = cardOf(materialName.slice(TEXT_PREFIX.length), room);
  if (!card) return null;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(card.size[0] * card.density);
  canvas.height = Math.round(card.size[1] * card.density);
  const texture = new THREE.CanvasTexture(canvas);
  texture.flipY = false;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.premultiplyAlpha = true;
  texture.anisotropy = anisotropy;
  const draw = () => {
    print(canvas, card.background, card.blocks, card.margin * card.density, card.measure);
    texture.needsUpdate = true;
  };
  draw();
  document.fonts.ready.then(draw);
  return texture;
}

/** What goes on the card a mesh name stands for, if it is in `room`. */
function cardOf(mesh: string, room: RoomId) {
  const exhibit = EXHIBITS.find((candidate) => candidate.release === room && labelName(candidate.id) === mesh);
  if (exhibit) {
    const wing = WINGS.find((candidate) => candidate.release === exhibit.release)!;
    return {
      size: [LABEL.width, LABEL.height],
      density: LABEL_DENSITY,
      margin: 0.022,
      measure: 1,
      background: CARD,
      blocks: [
        { text: exhibit.title, size: 46, weight: 600, color: INK },
        { text: `Music Assistant ${exhibit.release} · ${wing.season}`, size: 26, weight: 400, color: MUTED, gap: 0.5 },
        { text: exhibit.plaque, size: 30, weight: 400, color: INK, gap: 1.4 },
      ] satisfies Block[],
    };
  }
  const wing = WINGS.find((candidate) => candidate.release === room && wallTextName(candidate.release) === mesh);
  if (!wing) return null;
  const [title, motto] = wing.name.split(":").map((part) => part.trim());
  const [r, g, b] = MATERIALS[FINISHES[wing.release].accent!].color!;
  const lettering = 0.2126 * r + 0.7152 * g + 0.0722 * b > LIGHT_PAINT ? INK : LETTERING;
  return {
    size: [WALL_TEXT.width, WALL_TEXT.height],
    density: WALL_DENSITY,
    margin: 0.3,
    // A readable column on the left of the panel, as exhibition intros are set.
    measure: 0.75,
    background: null,
    blocks: [
      { text: title, size: 130, weight: 600, color: lettering },
      { text: motto ?? "", size: 64, weight: 400, color: lettering, gap: 0.35 },
      { text: wing.introPlaque, size: 44, weight: 400, color: lettering, gap: 1.6 },
      { text: `Music Assistant ${wing.release} · ${wing.season}`, size: 34, weight: 600, color: lettering, gap: 1.6 },
    ] satisfies Block[],
  };
}

/** Fills the canvas with `background`, if any, and sets the blocks top-down from the margin, in the page's sans. */
function print(canvas: HTMLCanvasElement, background: string | null, blocks: Block[], margin: number, measure: number) {
  const context = canvas.getContext("2d")!;
  const family = getComputedStyle(document.body).fontFamily;
  const width = (canvas.width - margin * 2) * measure;
  context.clearRect(0, 0, canvas.width, canvas.height);
  if (background) {
    context.fillStyle = background;
    context.fillRect(0, 0, canvas.width, canvas.height);
  }
  context.textBaseline = "top";
  let y = margin;
  for (const block of blocks) {
    context.font = `${block.weight} ${block.size}px ${family}`;
    context.fillStyle = block.color;
    y += (block.gap ?? 0) * block.size;
    for (const line of wrap(context, block.text, width)) {
      context.fillText(line, margin, y);
      y += block.size * 1.25;
    }
  }
}

/** The text broken into lines no wider than `width`. */
function wrap(context: CanvasRenderingContext2D, text: string, width: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(" ")) {
    const next = line ? `${line} ${word}` : word;
    if (line && context.measureText(next).width > width) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  return line ? [...lines, line] : lines;
}
