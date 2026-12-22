import * as THREE from "three";
import { footprint, localRect, type Room, type RoomId, toWorld, WALL_THICKNESS } from "@/lib/museum/space";
import type { Rect } from "@/lib/town/movement";
import { seededRandom } from "@/lib/town/scatter";
import { ARCHWAYS, BENCHES, benchRect, BOUNDS, CAMERA_WALLS, INFO_DESK, PYRAMID, ROOMS, SLOTS } from "../floor-plan";

/** How each room is floored. Boards run from the door to the end wall. */
type Finish =
  | { kind: "marble" }
  | { kind: "boards"; color: string; width: number; rug?: { color: string; border: string } };

/** Canvas pixels per metre of floor. */
const RESOLUTION = 28;
const WIDTH = BOUNDS.maxX - BOUNDS.minX;
const DEPTH = BOUNDS.maxZ - BOUNDS.minZ;
const SEED = 2026;

const FINISHES: Record<RoomId, Finish> = {
  hall: { kind: "marble" },
  "2.8": { kind: "boards", color: "#e6d6ba", width: 0.18 },
  "2.9": { kind: "boards", color: "#ece4d6", width: 0.22 },
  "2.10": { kind: "boards", color: "#6f4a30", width: 0.16 },
  "2.11": { kind: "boards", color: "#b88c5b", width: 0.2, rug: { color: "#eee4cf", border: "#8d2a32" } },
};

const MARBLE = {
  cream: "#ebe4d6",
  grey: "#b9ae9e",
  border: "#9d9283",
  fillet: "#b8955a",
  dark: "#6f6457",
  /** Tile side, laid on the diagonal. */
  tile: 1.6,
  borderWidth: 0.9,
};
const MEDALLION = { radius: 4, gold: "#c7a466", shade: "#8c8173", light: "#f3ecdf" };
/** The direction the veins run, in radians. */
const VEIN_SLANT = 0.5;
const BOARD = { shortest: 1.4, longest: 3.4, seam: "rgba(80, 58, 38, 0.28)" };
const CONFETTI = {
  colors: ["#f28fb3", "#7fd8b8", "#f6d35c", "#8ec5f2", "#c6a6f2", "#ffb070"],
  count: 420,
  /** Scattered over the last few metres before the end wall, thickest at the wall. */
  reach: 8,
};
/** Soft contact shadow round everything standing on the floor: its darkness and spread in metres. */
const SHADE = {
  wall: { alpha: 0.42, spread: 0.6 },
  furniture: { alpha: 0.32, spread: 0.22 },
};

/** The museum's whole floor, painted once: marble in the hall, boards in the wings, soft shadow at every foot. */
export function floorTexture(anisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(WIDTH * RESOLUTION);
  canvas.height = Math.round(DEPTH * RESOLUTION);
  const context = canvas.getContext("2d");
  if (context) paint(context);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = anisotropy;
  return texture;
}

/** Paints every room, then the thresholds, the confetti and the shadows, in world metres. */
function paint(context: CanvasRenderingContext2D) {
  const random = seededRandom(SEED);
  // Canvas rows run along +z from the far north edge, which is the plane's top edge once laid flat.
  context.setTransform(RESOLUTION, 0, 0, RESOLUTION, -BOUNDS.minX * RESOLUTION, -BOUNDS.minZ * RESOLUTION);
  context.fillStyle = MARBLE.border;
  context.fillRect(BOUNDS.minX, BOUNDS.minZ, WIDTH, DEPTH);

  for (const room of Object.values(ROOMS)) {
    const finish = FINISHES[room.id];
    if (finish.kind === "marble") paintMarble(context, room, random);
    else paintBoards(context, room, finish, random);
  }
  for (const arch of ARCHWAYS) {
    context.fillStyle = MARBLE.border;
    fill(context, arch);
  }
  paintMedallion(context);
  paintConfetti(context, ROOMS["2.8"], random);
  paintShade(context);
}

/** A diagonal checker of cream and grey marble inside a darker border, with veins. */
function paintMarble(context: CanvasRenderingContext2D, room: Room, random: () => number) {
  const inner = innerRect(room);
  const field = inset(inner, MARBLE.borderWidth);
  context.fillStyle = MARBLE.border;
  fill(context, inner);
  veins(context, inner, 60, "rgba(255, 255, 255, 0.12)", random);

  context.save();
  context.beginPath();
  context.rect(field.x - field.w / 2, field.z - field.d / 2, field.w, field.d);
  context.clip();
  context.translate(field.x, field.z);
  context.rotate(Math.PI / 4);
  const reach = Math.ceil(Math.hypot(field.w, field.d) / 2 / MARBLE.tile) + 1;
  for (let row = -reach; row < reach; row += 1) {
    for (let column = -reach; column < reach; column += 1) {
      const light = (row + column) % 2 === 0;
      const tile = { x: (column + 0.5) * MARBLE.tile, z: (row + 0.5) * MARBLE.tile, w: MARBLE.tile, d: MARBLE.tile };
      context.fillStyle = shade(light ? MARBLE.cream : MARBLE.grey, (random() - 0.5) * 0.05);
      fill(context, tile);
      veins(context, tile, 2, light ? "rgba(140, 125, 105, 0.12)" : "rgba(255, 255, 255, 0.13)", random);
    }
  }
  context.strokeStyle = "rgba(95, 84, 70, 0.3)";
  context.lineWidth = 0.014;
  for (let line = -reach; line <= reach; line += 1) {
    const at = line * MARBLE.tile;
    const span = reach * MARBLE.tile;
    stroke(context, at, -span, at, span);
    stroke(context, -span, at, span, at);
  }
  context.restore();

  // A gilt fillet between the border and the field, with a dark hairline inside it.
  context.lineWidth = 0.06;
  context.strokeStyle = MARBLE.fillet;
  outline(context, inset(field, -0.06));
  context.lineWidth = 0.025;
  context.strokeStyle = MARBLE.dark;
  outline(context, field);
}

/** A compass rose inlaid under the pyramid. */
function paintMedallion(context: CanvasRenderingContext2D) {
  const { x, z } = PYRAMID;
  const { radius, gold, shade: dark, light } = MEDALLION;
  disc(context, x, z, radius, MARBLE.border);
  ring(context, x, z, radius - 0.14, 0.07, gold);
  disc(context, x, z, radius - 0.32, light);
  ring(context, x, z, radius - 0.5, 0.03, dark);
  // Long points north, east, south and west, short ones between, each in a light and a dark half.
  for (let point = 0; point < 8; point += 1) {
    const angle = (point * Math.PI) / 4;
    const long = point % 2 === 0;
    const tip = long ? radius - 0.62 : radius - 1.6;
    const waist = long ? 0.62 : 0.42;
    for (const side of [-1, 1]) {
      context.fillStyle = long ? (side < 0 ? dark : MARBLE.grey) : side < 0 ? gold : shade(gold, 0.12);
      context.beginPath();
      context.moveTo(x, z);
      context.lineTo(x + Math.sin(angle) * tip, z - Math.cos(angle) * tip);
      context.lineTo(x + Math.sin(angle + side * 0.39) * waist * 1.2, z - Math.cos(angle + side * 0.39) * waist * 1.2);
      context.closePath();
      context.fill();
    }
  }
  disc(context, x, z, 0.42, gold);
  disc(context, x, z, 0.24, light);
}

/** Planks along the room's axis in staggered lengths, each a shade off the next, and a rug if it has one. */
function paintBoards(
  context: CanvasRenderingContext2D,
  room: Room,
  finish: Extract<Finish, { kind: "boards" }>,
  random: () => number,
) {
  const inner = innerRect(room);
  const alongX = Math.abs(room.axis.x) > Math.abs(room.axis.z);
  const length = alongX ? inner.w : inner.d;
  const across = alongX ? inner.d : inner.w;
  const startAlong = (alongX ? inner.x : inner.z) - length / 2;
  const startAcross = (alongX ? inner.z : inner.x) - across / 2;
  const plank = (along: number, side: number, size: number, width: number): Rect =>
    alongX
      ? { x: along + size / 2, z: side + width / 2, w: size, d: width }
      : { x: side + width / 2, z: along + size / 2, w: width, d: size };

  context.strokeStyle = BOARD.seam;
  context.lineWidth = 0.012;
  for (let side = startAcross; side < startAcross + across; side += finish.width) {
    let along = startAlong - random() * BOARD.longest;
    while (along < startAlong + length) {
      const size = BOARD.shortest + random() * (BOARD.longest - BOARD.shortest);
      const board = plank(along, side, size, finish.width);
      context.fillStyle = shade(finish.color, (random() - 0.5) * 0.09);
      fill(context, board);
      context.strokeRect(board.x - board.w / 2, board.z - board.d / 2, board.w, board.d);
      along += size;
    }
  }
  if (finish.rug) {
    const rug = localRect(room, room.depth / 2 + 1, 0, room.depth * 0.5, room.width * 0.45);
    context.fillStyle = finish.rug.border;
    fill(context, rug);
    context.fillStyle = finish.rug.color;
    fill(context, inset(rug, 0.35));
  }
}

/** Confetti left over from the party, thickest at the end wall. */
function paintConfetti(context: CanvasRenderingContext2D, room: Room, random: () => number) {
  const end = room.depth - WALL_THICKNESS / 2 - 0.15;
  const half = room.width / 2 - WALL_THICKNESS / 2 - 0.15;
  for (let piece = 0; piece < CONFETTI.count; piece += 1) {
    const u = end - CONFETTI.reach * random() ** 2;
    const v = (random() * 2 - 1) * half;
    const at = toWorld(room, u, v);
    context.save();
    context.translate(at.x, at.z);
    context.rotate(random() * Math.PI);
    context.fillStyle = CONFETTI.colors[Math.floor(random() * CONFETTI.colors.length)];
    context.fillRect(-0.035, -0.02, 0.07, 0.04);
    context.restore();
  }
}

/** Soft contact shadows at the foot of walls, panels and furniture. */
function paintShade(context: CanvasRenderingContext2D) {
  const furniture = [
    ...BENCHES.map((bench) => inset(benchRect(bench), 0.05)),
    INFO_DESK,
    ...Object.values(SLOTS)
      .filter((slot) => slot.wall === "floor")
      .map((slot) => footprint(ROOMS[slot.room], slot)),
  ];
  for (const [rects, { alpha, spread }] of [
    [CAMERA_WALLS, SHADE.wall],
    [furniture, SHADE.furniture],
  ] as const) {
    context.save();
    context.shadowColor = `rgba(45, 34, 22, ${alpha})`;
    context.shadowBlur = spread * RESOLUTION;
    context.fillStyle = "#3a2e22";
    for (const rect of rects) fill(context, rect);
    context.restore();
  }
}

/** A few faint veins drifting across `rect` on a shared slant, as in cut marble. */
function veins(context: CanvasRenderingContext2D, rect: Rect, count: number, color: string, random: () => number) {
  context.strokeStyle = color;
  for (let vein = 0; vein < count; vein += 1) {
    const angle = VEIN_SLANT + (random() - 0.5) * 0.5;
    const length = Math.max(rect.w, rect.d) * (0.6 + random() * 0.6);
    const x = rect.x + (random() - 0.5) * rect.w;
    const z = rect.z + (random() - 0.5) * rect.d;
    const dx = (Math.cos(angle) * length) / 2;
    const dz = (Math.sin(angle) * length) / 2;
    // Bowed a little to one side of the straight line.
    const bow = (random() - 0.5) * length * 0.25;
    context.lineWidth = 0.008 + random() * 0.018;
    context.beginPath();
    context.moveTo(x - dx, z - dz);
    context.quadraticCurveTo(x - Math.sin(angle) * bow, z + Math.cos(angle) * bow, x + dx, z + dz);
    context.stroke();
  }
}

/** The floor inside a room's walls. */
function innerRect(room: Room): Rect {
  return localRect(room, room.depth / 2, 0, room.depth - WALL_THICKNESS, room.width - WALL_THICKNESS);
}

/** `rect` shrunk by `margin` on every side. */
function inset(rect: Rect, margin: number): Rect {
  return { x: rect.x, z: rect.z, w: rect.w - margin * 2, d: rect.d - margin * 2 };
}

/** `hex` made lighter (positive) or darker (negative) by `amount`, as a CSS colour. */
function shade(hex: string, amount: number): string {
  const value = parseInt(hex.slice(1), 16);
  const channel = (shift: number) => Math.round(Math.min(255, Math.max(0, ((value >> shift) & 255) * (1 + amount))));
  return `rgb(${channel(16)}, ${channel(8)}, ${channel(0)})`;
}

/** Fills a centred rect. */
function fill(context: CanvasRenderingContext2D, rect: Rect) {
  context.fillRect(rect.x - rect.w / 2, rect.z - rect.d / 2, rect.w, rect.d);
}

/** Strokes a centred rect's outline. */
function outline(context: CanvasRenderingContext2D, rect: Rect) {
  context.strokeRect(rect.x - rect.w / 2, rect.z - rect.d / 2, rect.w, rect.d);
}

/** Strokes a straight line. */
function stroke(context: CanvasRenderingContext2D, x1: number, z1: number, x2: number, z2: number) {
  context.beginPath();
  context.moveTo(x1, z1);
  context.lineTo(x2, z2);
  context.stroke();
}

/** Fills a circle. */
function disc(context: CanvasRenderingContext2D, x: number, z: number, radius: number, color: string) {
  context.fillStyle = color;
  context.beginPath();
  context.arc(x, z, radius, 0, Math.PI * 2);
  context.fill();
}

/** Strokes a circle. */
function ring(context: CanvasRenderingContext2D, x: number, z: number, radius: number, width: number, color: string) {
  context.strokeStyle = color;
  context.lineWidth = width;
  context.beginPath();
  context.arc(x, z, radius, 0, Math.PI * 2);
  context.stroke();
}
