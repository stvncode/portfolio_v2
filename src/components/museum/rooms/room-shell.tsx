"use client";

import * as THREE from "three";
import { solid } from "@/components/town/kit/materials";
import { Block, Box } from "@/components/town/kit/shapes";
import {
  type Face,
  innerFaces,
  localRect,
  panelSolid,
  type Room,
  type RoomId,
  subtractRects,
} from "@/lib/museum/space";
import type { Rect } from "@/lib/town/movement";
import { ARCH_HEIGHT, ARCH_WIDTH, BENCHES, benchRect, doorwaysOf, SKYLIGHTS, wallsOf } from "../floor-plan";
import { brass, glowing, type Mood, MOODS, polished, velvet } from "../materials";

type Tone = "wall" | "wainscot" | "trim" | "skirting";

/** A moulding along a wall: its height range, how far it stands out, and what it's made of. */
interface Band {
  bottom: number;
  top: number;
  depth: number;
  tone: Tone | "brass";
}

/** Where an archway's round top springs from its straight sides. */
export const ARCH_SPRING = ARCH_HEIGHT - ARCH_WIDTH / 2;
/** Every wall is this stone where no room's colour covers it: inside the archways, mostly. */
export const STONE = MOODS.hall.trim;

export const CEILING_THICKNESS = 0.3;
const LINING = 0.02;
/** Lower walls are panelled up to here. */
const WAINSCOT = { hall: 1.26, wing: 1 };
const STILE_SPACING = 1.5;
const STILE = { width: 0.08, depth: 0.03 };

const HALL_BANDS: Band[] = [
  { bottom: 0, top: 0.3, depth: 0.06, tone: "skirting" },
  { bottom: 1.2, top: 1.32, depth: 0.07, tone: "trim" },
  // A string course just above the archways.
  { bottom: 6.55, top: 6.8, depth: 0.1, tone: "trim" },
  // The cornice steps out three times under the ceiling.
  { bottom: 10.1, top: 10.35, depth: 0.08, tone: "trim" },
  { bottom: 10.35, top: 10.65, depth: 0.18, tone: "trim" },
  { bottom: 10.65, top: 11, depth: 0.3, tone: "trim" },
];

const WING_BANDS: Band[] = [
  { bottom: 0, top: 0.24, depth: 0.05, tone: "skirting" },
  { bottom: 0.95, top: 1.05, depth: 0.06, tone: "trim" },
  // A slim brass picture rail.
  { bottom: 4.62, top: 4.66, depth: 0.05, tone: "brass" },
  { bottom: 6.45, top: 6.65, depth: 0.08, tone: "trim" },
  { bottom: 6.65, top: 7, depth: 0.22, tone: "trim" },
];

const ARCH = {
  jamb: 0.34,
  depth: 0.07,
  /** Top of the flat frame over the arch. */
  top: ARCH_HEIGHT + 0.38,
  archivolt: 0.2,
};

const WELL_DEPTH = 0.9;
const WELL_WALL = 0.12;
const MUNTIN = 0.06;
const GLASS_GLOW = 1.05;

const BENCH = {
  length: 2.2,
  depth: 0.6,
  wood: "#4a3426",
};

const SPANDREL = archFill(LINING * 2);
const ARCHIVOLT = archivoltShape();

/** A room's walls, mouldings, ceiling and entrance panel. Nothing in it moves: put it inside a `Batched`. */
export function RoomShell({ room }: { room: Room }) {
  const mood = MOODS[room.id];
  const isHall = room.id === "hall";
  const bands = isHall ? HALL_BANDS : WING_BANDS;
  const wainscot = isHall ? WAINSCOT.hall : WAINSCOT.wing;
  // Below the arches each face stops at a doorway; above them it runs on over it.
  const low = innerFaces(room, doorwaysOf(room));
  const high = innerFaces(room).walls;

  return (
    <>
      {wallsOf(room).map((wall) => (
        <FloorBlock key={`${wall.x}:${wall.z}`} rect={wall} height={wall.height} color={STONE} />
      ))}
      {low.walls.map((face) => (
        <group key={`low:${face.x}:${face.z}`} position={[face.x, 0, face.z]} rotation={[0, face.rotationY, 0]}>
          <Lining length={face.length} bottom={0} top={wainscot} color={mood.wainscot} />
          <Lining length={face.length} bottom={wainscot} top={ARCH_HEIGHT} color={mood.wall} />
          <Stiles length={face.length} top={wainscot} color={mood.trim} />
          {bands
            .filter((band) => band.top <= ARCH_HEIGHT)
            .map((band) => (
              <Moulding key={band.bottom} length={face.length} band={band} mood={mood} />
            ))}
        </group>
      ))}
      {high.map((face) => (
        <group key={`high:${face.x}:${face.z}`} position={[face.x, 0, face.z]} rotation={[0, face.rotationY, 0]}>
          <Lining length={face.length} bottom={ARCH_HEIGHT} top={room.height} color={mood.wall} />
          {bands
            .filter((band) => band.bottom >= ARCH_HEIGHT)
            .map((band) => (
              <Moulding key={band.bottom} length={face.length} band={band} mood={mood} />
            ))}
        </group>
      ))}
      {low.doors.map((face) => (
        <ArchSurround key={`${face.x}:${face.z}`} face={face} mood={mood} />
      ))}
      <Ceiling room={room} mood={mood} />
      <EntrancePanel room={room} mood={mood} />
    </>
  );
}

/** The stone frame around an archway, on one room's side of it: jambs, the round arch and a keystone. */
export function ArchSurround({ face, mood }: { face: Face; mood: Mood }) {
  const half = ARCH_WIDTH / 2;
  const side = half + ARCH.jamb / 2;
  return (
    <group position={[face.x, 0, face.z]} rotation={[0, face.rotationY, 0]}>
      {[-side, side].map((x) => (
        <group key={x}>
          <Box position={[x, ARCH.top / 2, ARCH.depth / 2]} size={[ARCH.jamb, ARCH.top, ARCH.depth]} color={mood.trim} />
          <Box position={[x, 0.22, 0.06]} size={[ARCH.jamb + 0.08, 0.44, 0.12]} color={mood.skirting} />
          <Box position={[x, ARCH_SPRING, 0.06]} size={[ARCH.jamb + 0.1, 0.16, 0.12]} color={mood.trim} />
        </group>
      ))}
      <Box position={[0, ARCH.top - 0.17, 0.05]} size={[ARCH_WIDTH + ARCH.jamb * 2 + 0.16, 0.34, 0.1]} color={mood.trim} />
      <mesh position={[0, 0, 0]} geometry={SPANDREL} material={solid(mood.trim)} />
      <mesh position={[0, ARCH_SPRING, 0]} geometry={ARCHIVOLT} material={solid(mood.trim)} />
      <Box position={[0, ARCH_HEIGHT - 0.08, 0.07]} size={[0.44, 0.58, 0.14]} color={mood.trim} />
    </group>
  );
}

/** The benches in a room: upholstered seats on dark wood. */
export function Benches({ room }: { room: RoomId }) {
  const cushion = velvet(MOODS[room].velvet);
  const wood = polished(BENCH.wood);
  return (
    <>
      {BENCHES.filter((bench) => bench.room === room).map((bench) => (
        <group key={`${bench.x}:${bench.z}`} position={[bench.x, 0, bench.z]} rotation={[0, bench.facing, 0]}>
          {[-1, 1].map((end) => (
            <Block key={end} position={[end * (BENCH.length / 2 - 0.14), 0, 0]} size={[0.1, 0.34, BENCH.depth - 0.1]} material={wood} />
          ))}
          <Box position={[0, 0.17, 0]} size={[BENCH.length - 0.4, 0.06, 0.08]} material={wood} />
          <Box position={[0, 0.35, 0]} size={[BENCH.length - 0.04, 0.03, BENCH.depth - 0.04]} material={brass} />
          <Box position={[0, 0.41, 0]} size={[BENCH.length, 0.1, BENCH.depth]} material={cushion} />
        </group>
      ))}
    </>
  );
}

/** A plain block standing on `rect`. */
export function FloorBlock({ rect, height, color }: { rect: Rect; height: number; color: string }) {
  return <Block position={[rect.x, 0, rect.z]} size={[rect.w, height, rect.d]} color={color} />;
}

/** The colour a room's walls show, in a thin skin over the stone. Local x runs along the face. */
function Lining({ length, bottom, top, color }: { length: number; bottom: number; top: number; color: string }) {
  if (top <= bottom) return null;
  return <Box position={[0, (bottom + top) / 2, LINING / 2]} size={[length, top - bottom, LINING]} color={color} />;
}

/** One moulding along a face. */
function Moulding({ length, band, mood }: { length: number; band: Band; mood: Mood }) {
  const material = band.tone === "brass" ? brass : solid(mood[band.tone]);
  return (
    <Box
      position={[0, (band.bottom + band.top) / 2, band.depth / 2]}
      size={[length, band.top - band.bottom, band.depth]}
      material={material}
    />
  );
}

/** Upright strips that divide the panelling into bays. */
function Stiles({ length, top, color }: { length: number; top: number; color: string }) {
  const bays = Math.max(1, Math.round(length / STILE_SPACING));
  return (
    <>
      {Array.from({ length: bays + 1 }, (_, index) => (
        <Box
          key={index}
          position={[-length / 2 + (index * length) / bays, top / 2, STILE.depth / 2]}
          size={[STILE.width, top, STILE.depth]}
          color={color}
        />
      ))}
    </>
  );
}

/** The ceiling, with a hole and a light well for each skylight. The hall's pyramid is in `Pyramid`. */
function Ceiling({ room, mood }: { room: Room; mood: Mood }) {
  const skylights = SKYLIGHTS.filter((skylight) => skylight.room === room.id);
  const outline = localRect(room, room.depth / 2, 0, room.depth, room.width);
  const pieces = subtractRects(
    outline,
    skylights.map((skylight) => skylight.rect),
  );
  const top = room.height + CEILING_THICKNESS;
  return (
    <>
      {pieces.map((piece) => (
        <Box
          key={`${piece.x}:${piece.z}`}
          position={[piece.x, room.height + CEILING_THICKNESS / 2, piece.z]}
          size={[piece.w, CEILING_THICKNESS, piece.d]}
          color={mood.ceiling}
        />
      ))}
      {skylights
        .filter((skylight) => skylight.kind === "well")
        .map(({ rect }) => (
          <group key={`${rect.x}:${rect.z}`} position={[rect.x, top, rect.z]}>
            {[-1, 1].map((side) => (
              <group key={side}>
                <Box position={[side * (rect.w + WELL_WALL) / 2, WELL_DEPTH / 2, 0]} size={[WELL_WALL, WELL_DEPTH, rect.d + WELL_WALL * 2]} color={mood.ceiling} />
                <Box position={[0, WELL_DEPTH / 2, side * (rect.d + WELL_WALL) / 2]} size={[rect.w, WELL_DEPTH, WELL_WALL]} color={mood.ceiling} />
              </group>
            ))}
            <mesh position={[0, WELL_DEPTH, 0]} rotation={[Math.PI / 2, 0, 0]} material={glowing(mood.daylight, GLASS_GLOW)}>
              <planeGeometry args={[rect.w, rect.d]} />
            </mesh>
            {[-1, 0, 1].map((step) => (
              <Box key={`x${step}`} position={[(step * rect.w) / 4, WELL_DEPTH - MUNTIN, 0]} size={[MUNTIN, MUNTIN, rect.d]} color={mood.trim} />
            ))}
            <Box position={[0, WELL_DEPTH - MUNTIN, 0]} size={[rect.w, MUNTIN, MUNTIN]} color={mood.trim} />
            {/* A slim brass edge where the well meets the ceiling. */}
            {[-1, 1].map((side) => (
              <group key={`edge${side}`}>
                <Box position={[side * (rect.w / 2 + 0.05), -CEILING_THICKNESS - 0.03, 0]} size={[0.1, 0.06, rect.d + 0.2]} material={brass} />
                <Box position={[0, -CEILING_THICKNESS - 0.03, side * (rect.d / 2 + 0.05)]} size={[rect.w, 0.06, 0.1]} material={brass} />
              </group>
            ))}
          </group>
        ))}
    </>
  );
}

/** The free-standing wall a little way into a wing, with a skirting and a capping. */
function EntrancePanel({ room, mood }: { room: Room; mood: Mood }) {
  const panel = panelSolid(room);
  if (!panel) return null;
  return (
    <>
      <FloorBlock rect={panel} height={panel.height} color={mood.wainscot} />
      <FloorBlock rect={{ ...panel, w: panel.w + 0.08, d: panel.d + 0.08 }} height={0.24} color={mood.skirting} />
      <Block
        position={[panel.x, panel.height, panel.z]}
        size={[panel.w + 0.12, 0.12, panel.d + 0.12]}
        color={mood.trim}
      />
    </>
  );
}

/**
 * What fills an archway's opening between its round top and the square above it,
 * `depth` thick from z = 0. It reaches a little past the crown, so its two halves stay one shape.
 */
export function archFill(depth: number): THREE.ExtrudeGeometry {
  const half = ARCH_WIDTH / 2;
  const shape = new THREE.Shape();
  shape.moveTo(-half, ARCH_SPRING);
  shape.lineTo(-half, ARCH_HEIGHT + 0.1);
  shape.lineTo(half, ARCH_HEIGHT + 0.1);
  shape.lineTo(half, ARCH_SPRING);
  shape.absarc(0, ARCH_SPRING, half, 0, Math.PI, false);
  return new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 24 });
}

/** The moulded band that follows an arch's curve. */
function archivoltShape(): THREE.ExtrudeGeometry {
  const inner = ARCH_WIDTH / 2;
  const outer = inner + ARCH.archivolt;
  const shape = new THREE.Shape();
  shape.absarc(0, 0, outer, 0, Math.PI, false);
  shape.lineTo(-inner, 0);
  shape.absarc(0, 0, inner, Math.PI, 0, true);
  shape.lineTo(outer, 0);
  return new THREE.ExtrudeGeometry(shape, { depth: ARCH.depth, bevelEnabled: false, curveSegments: 24 });
}
