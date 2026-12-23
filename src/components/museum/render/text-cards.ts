import * as THREE from "three";
import { EXHIBITS, WINGS } from "@/data/museum";
import contributors from "@/data/museum-contributors.json";
import { DISPLAY_TITLES } from "@/lib/museum/contributor-facts";
import { layoutPortrait } from "@/lib/museum/frame-layout";
import {
  EMPTY_FRAME,
  FINISHES,
  LABEL,
  labelName,
  MATERIALS,
  NAMES_WALL,
  PEOPLE_CARDS,
  PEOPLE_TEXT,
  portraitTextName,
  PORTRAITS,
  SKYLINE_TEXT,
  skylineSpot,
  WALL_TEXT,
  wallTextName,
} from "@/lib/museum/plan";
import type { RoomId } from "@/lib/museum/space";

/** A baked card's material is named this prefix plus the card's mesh name. */
export const TEXT_PREFIX = "text:";

/** Pixels per metre: labels are read up close, the wall text from across the room. */
const LABEL_DENSITY = 2560;
const WALL_DENSITY = 465;
const PORTRAIT_DENSITY = 900;
/** The names fill a 4k texture across, or half that on phones. */
const NAMES_PIXELS = 4096;
const NAME_COLUMNS = 8;
/** Warm white card stock. */
const CARD = "#ece7dc";
const INK = "#26231f";
const MUTED = "#6b655c";
/** Vinyl lettering on the wing's paint: white on dark paint, ink on light paint brighter than this luminance. */
const LETTERING = "#fbf8f1";
const LIGHT_PAINT = 0.2;
/** Letters cut in pale marble, and gilded ones on dark marble. */
const CUT = "#2b2722";
const VEIN = "#6f7075";
const GILT = "#d9b56a";
const PENCIL = "#8d877d";
const DAY = 24 * 60 * 60 * 1000;

type Paint = (context: CanvasRenderingContext2D, family: string) => void;

/** A card's size in metres and how it is drawn, in pixels, `density` to the metre. */
interface Card {
  size: [number, number];
  density: number;
  /** Null leaves the card clear around its letters. */
  background: string | null;
  paint: Paint;
}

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
 * What is printed on a baked card in `room`, by the card material's name: an exhibit's label, a wall text or the
 * contributors' lettering, the last two clear around their letters. Null for any other material. `small` halves the
 * largest card for phones. The texture redraws once the page's font has loaded.
 */
export function textCardTexture(materialName: string, room: RoomId, anisotropy: number, small: boolean): THREE.CanvasTexture | null {
  const card = cardOf(materialName.slice(TEXT_PREFIX.length), room, small);
  if (!card) return null;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(card.size[0] * card.density);
  canvas.height = Math.round(card.size[1] * card.density);
  const texture = new THREE.CanvasTexture(canvas);
  texture.flipY = false;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = anisotropy;
  const draw = () => {
    const context = canvas.getContext("2d")!;
    context.clearRect(0, 0, canvas.width, canvas.height);
    if (card.background) {
      context.fillStyle = card.background;
      context.fillRect(0, 0, canvas.width, canvas.height);
    }
    card.paint(context, getComputedStyle(document.body).fontFamily);
    texture.needsUpdate = true;
  };
  draw();
  document.fonts.ready.then(draw);
  return texture;
}

/** What goes on the card a mesh name stands for, if it is in `room`. */
function cardOf(mesh: string, room: RoomId, small: boolean): Card | null {
  if (room === "contributors") return peopleCard(mesh, small);
  const exhibit = EXHIBITS.find((candidate) => candidate.release === room && labelName(candidate.id) === mesh);
  if (exhibit) {
    const wing = WINGS.find((candidate) => candidate.release === exhibit.release)!;
    return {
      size: [LABEL.width, LABEL.height],
      density: LABEL_DENSITY,
      background: CARD,
      paint: column(0.022 * LABEL_DENSITY, (LABEL.width - 0.044) * LABEL_DENSITY, [
        { text: exhibit.title, size: 46, weight: 600, color: INK },
        { text: `Music Assistant ${exhibit.release} · ${wing.season}`, size: 26, weight: 400, color: MUTED, gap: 0.5 },
        { text: exhibit.plaque, size: 30, weight: 400, color: INK, gap: 1.4 },
      ]),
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
    background: null,
    // A readable column on the left of the panel, as exhibition intros are set.
    paint: column(0.3 * WALL_DENSITY, (WALL_TEXT.width - 0.6) * 0.75 * WALL_DENSITY, [
      { text: title, size: 130, weight: 600, color: lettering },
      { text: motto ?? "", size: 64, weight: 400, color: lettering, gap: 0.35 },
      { text: wing.introPlaque, size: 44, weight: 400, color: lettering, gap: 1.6 },
      { text: `Music Assistant ${wing.release} · ${wing.season}`, size: 34, weight: 600, color: lettering, gap: 1.6 },
    ]),
  };
}

/** What goes on a card of the contributors' room. */
function peopleCard(mesh: string, small: boolean): Card | null {
  if (mesh === wallTextName("contributors")) {
    return {
      size: [PEOPLE_TEXT.width, PEOPLE_TEXT.height],
      density: WALL_DENSITY,
      background: null,
      paint: column(0, PEOPLE_TEXT.width * WALL_DENSITY, [
        { text: "The people behind it", size: 92, weight: 600, color: LETTERING },
        { text: introduction(), size: 44, weight: 400, color: LETTERING, gap: 1.2 },
      ]),
    };
  }
  if (mesh === PEOPLE_CARDS.names) {
    const density = NAMES_PIXELS / NAMES_WALL.size[0] / (small ? 2 : 1);
    return { size: NAMES_WALL.size, density, background: null, paint: names(density) };
  }
  if (mesh === PEOPLE_CARDS.skylineLeft || mesh === PEOPLE_CARDS.skylineRight) {
    // The year runs away from the door: to the left as you face the plinth's left side.
    const paint = months(mesh === PEOPLE_CARDS.skylineLeft);
    return { size: [SKYLINE_TEXT.width, SKYLINE_TEXT.height], density: WALL_DENSITY, background: null, paint };
  }
  if (mesh === PEOPLE_CARDS.emptyFrame) {
    const { w, h } = layoutPortrait(EMPTY_FRAME.size).picture;
    return { size: [w, h], density: PORTRAIT_DENSITY, background: CARD, paint: silhouette };
  }
  const invited = mesh === PEOPLE_CARDS.emptyFrameText;
  const rank = invited ? 0 : contributors.framed.findIndex((_, index) => portraitTextName(index + 1) === mesh) + 1;
  if (!invited && !rank) return null;
  const person = contributors.framed[rank - 1];
  const { w, h } = layoutPortrait(invited ? EMPTY_FRAME.size : PORTRAITS[rank - 1].size).lettering;
  const lines = invited
    ? ["This one is for you", "contributors.music-assistant.io"]
    : [`@${person.login}`, `${count(person.merged)} pull requests`];
  return { size: [w, h], density: PORTRAIT_DENSITY, background: null, paint: caption(lines) };
}

/** The introduction of the contributors' room, with the year's numbers. */
function introduction(): string {
  const { framed, others, merged, repos, to } = contributors;
  const until = new Date(`${to}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" });
  return (
    `In 2026, ${count(framed.length + others.length)} people had ${count(merged)} pull requests merged in ` +
    `${repos.map((repo) => `the ${repo}`).join(" and ")}, counted up to ${until}. ` +
    `Here are the ${framed.length} who sent the most, and the name of everyone else.`
  );
}

/** Blocks set top-down and left-aligned from `margin`, wrapped to `width`. */
function column(margin: number, width: number, blocks: Block[]): Paint {
  return (context, family) => {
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
  };
}

/** Two centred lines that fill a portrait's strip: a name, and smaller under it a count. */
function caption([name, detail]: string[]): Paint {
  return (context, family) => {
    const { width, height } = context.canvas;
    context.textAlign = "center";
    context.textBaseline = "middle";
    for (const [text, weight, color, size, y] of [
      [name, 600, INK, 0.4, 0.32],
      [detail, 400, MUTED, 0.27, 0.76],
    ] as const) {
      context.font = `${weight} ${size * height}px ${family}`;
      context.fillStyle = color;
      context.fillText(text, width / 2, y * height, width);
    }
  };
}

/** Everyone who isn't framed, in columns read top to bottom, under a heading, on veined marble. */
function names(density: number): Paint {
  return (context, family) => {
    const margin = 0.2 * density;
    const top = 0.88 * density;
    const { width, height } = context.canvas;
    veins(context, density);
    const rows = Math.ceil(contributors.others.length / NAME_COLUMNS);
    const pitch = (height - top - margin * 0.8) / rows;
    context.fillStyle = CUT;
    context.textBaseline = "top";
    context.font = `600 ${0.46 * density}px ${family}`;
    context.fillText(DISPLAY_TITLES.names, margin, 0.12 * density);
    context.font = `500 ${0.1 * density}px ${family}`;
    context.fillText(`${count(contributors.others.length)} more people who made 2026`, margin, 0.65 * density);
    context.font = `500 ${pitch * 0.72}px ${family}`;
    contributors.others.forEach(([login], index) => {
      const x = margin + (Math.floor(index / rows) * (width - margin)) / NAME_COLUMNS;
      context.fillText(String(login), x, top + (index % rows) * pitch);
    });
  };
}

/** Faint veins drifting across a slab: a wide soft one under each thin one. */
function veins(context: CanvasRenderingContext2D, density: number) {
  const { width, height } = context.canvas;
  context.strokeStyle = VEIN;
  context.lineJoin = "round";
  for (let vein = 0; vein < 11; vein += 1) {
    context.beginPath();
    for (let step = 0; step <= 80; step += 1) {
      const down = step / 80;
      const drift = 0.12 * Math.sin(down * (3 + (vein % 3)) + vein * 2.4) + 0.02 * Math.sin(down * 23 + vein * 5) + 0.006 * Math.sin(down * 71 + vein);
      context.lineTo((vein / 9 - 0.25 + down * 0.35 + drift) * width, down * height);
    }
    for (const [thickness, alpha] of [[0.07, 0.035], [0.025, 0.05], [0.004, 0.12]]) {
      context.lineWidth = thickness * (0.6 + (vein % 4) * 0.35) * density;
      context.globalAlpha = alpha;
      context.stroke();
    }
  }
  context.globalAlpha = 1;
}

/** The skyline's months, each under its bars, over its title. `reversed` runs the year right to left. */
function months(reversed: boolean): Paint {
  return (context, family) => {
    const { width, height } = context.canvas;
    context.fillStyle = GILT;
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.font = `500 ${height * 0.16}px ${family}`;
    for (let month = 0; month < 12; month += 1) {
      const name = new Date(Date.UTC(2026, month)).toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" }).slice(0, 3);
      const middle = (Date.UTC(2026, month, 15) - Date.UTC(2026, 0)) / DAY;
      const at = (0.5 + skylineSpot(middle).along / SKYLINE_TEXT.width) * width;
      context.fillText(name, reversed ? width - at : at, height * 0.17);
    }
    context.font = `600 ${height * 0.28}px ${family}`;
    context.fillText("2026, one bar for every day", width / 2, height * 0.66);
  };
}

/** A head and shoulders in light pencil. */
const silhouette: Paint = (context) => {
  const { width: size } = context.canvas;
  const at = (x: number, y: number) => [x * size, y * size] as const;
  context.strokeStyle = PENCIL;
  context.lineCap = "round";
  // A few loose passes over the same line.
  for (const [shift, alpha] of [[0, 0.8], [0.006, 0.45], [-0.005, 0.35]]) {
    context.globalAlpha = alpha;
    context.lineWidth = size * 0.005;
    context.beginPath();
    context.ellipse(...at(0.5 + shift, 0.38 - shift), size * 0.145, size * 0.185, shift * 4, 0, Math.PI * 2);
    context.moveTo(...at(0.44 + shift, 0.555));
    context.bezierCurveTo(...at(0.445, 0.64 + shift), ...at(0.4, 0.665), ...at(0.31 + shift, 0.695));
    context.bezierCurveTo(...at(0.2, 0.73 + shift), ...at(0.165, 0.82), ...at(0.15 + shift, 1));
    context.moveTo(...at(0.56 + shift, 0.555));
    context.bezierCurveTo(...at(0.555, 0.64 - shift), ...at(0.6, 0.665), ...at(0.69 + shift, 0.695));
    context.bezierCurveTo(...at(0.8, 0.73 - shift), ...at(0.835, 0.82), ...at(0.85 + shift, 1));
    context.stroke();
  }
  context.globalAlpha = 1;
};

/** A number with its thousands apart. */
function count(value: number): string {
  return value.toLocaleString("en-US");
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
