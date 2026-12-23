import { createHash } from "node:crypto";
import { EXHIBITS, MONA_LISA_ID } from "@/data/museum";
import type { Point } from "@/lib/town/pathfinding";
import { type Box, layoutFrame, layoutPortrait, MOULDING } from "./frame-layout";
import {
  ARCH_HEIGHT,
  ARCH_WIDTH,
  BENCH,
  BENCHES,
  canvasName,
  CLOSED_WINGS,
  DAIS,
  DESK_HEIGHT,
  EMPTY_FRAME,
  ENTRANCE,
  EXPOSURE,
  FINISHES,
  GALLERIES,
  INFO_DESK,
  LABEL,
  LAMP_COLOR,
  labelName,
  MATERIALS,
  MODELS,
  MONA_LISA_LIGHT,
  NAMES_WALL,
  PEOPLE_CARDS,
  PEOPLE_TEXT,
  PICTURE_LIGHT,
  PIECES,
  PLINTHS,
  portraitName,
  portraitTextName,
  PORTRAITS,
  PYRAMID,
  ROOMS,
  signText,
  SKY,
  SKYLIGHTS,
  SKYLINE,
  SKYLINE_TEXT,
  SLOTS,
  STANCHIONS,
  standOf,
  SUN,
  TO_SUN,
  VIEWS,
  WALL_PLINTH,
  WALL_TEXT,
  wallTextName,
  WASH,
  WELL_DEPTH,
} from "./plan";
import {
  footprint,
  localRect,
  PANEL_THICKNESS,
  panelSolid,
  type Room,
  type RoomId,
  type Slot,
  type SlotPose,
  slotPose,
  toWorld,
  type Vec3Like,
  WALL_THICKNESS,
} from "./space";

/** Blender's axes: x east, y north, z up. */
type Vec3 = [number, number, number];
type Vec2 = [number, number];
type Wall = "N" | "E" | "S" | "W";
/** A room's inner faces: x and y ranges. */
type Inner = { x: Vec2; y: Vec2 };

/** The names' marble is lit to its very edge, and less than the prints: it is paler than they are. */
const SLAB_EDGE = 0.03;
const SLAB_LIGHT = 0.8;

/** The floor plan as the Blender build reads it from .museum-cache/plan.json. */
export type BakePlan = ReturnType<typeof bakePlan>;

const NOTE =
  "Metres, in Blender's axes: x east, y north, z up, which are (x, -z, y) of the three.js frame. " +
  "Room x and y ranges are the walls' inner faces. An opening's offset runs along its wall from the wall's middle, " +
  "positive to the right when facing the wall from inside. rot is degrees counter-clockwise about z; at 0 a prop faces -y. " +
  "Rects in a frame are [x, y, w, h] from the frame's middle, x along `right` and y up. " +
  "A sculpture stands on the free top of its dais or plinth: `size` is [w, d] before turning and `base` the top's z; " +
  "`heading` turns it like rot, so its -y faces the visitors, and it rises at most `maxHeight` above `base`.";

/** The whole bake input: rooms with their openings, art, props and lights, plus sky, sun, materials and views. */
export function bakePlan() {
  return {
    $comment: NOTE,
    wallThickness: WALL_THICKNESS,
    exposure: EXPOSURE,
    sky: SKY,
    sun: { ...SUN, direction: vec3(TO_SUN) },
    materials: MATERIALS,
    rooms: Object.values(ROOMS).filter(({ id }) => !CLOSED_WINGS.includes(id)).map(bakeRoom),
    views: VIEWS.map((view) => ({ id: view.id, pos: vec3(view.position), look: vec3(view.target), fov: view.fov })),
  };
}

/** A short fingerprint of everything that changes the bake. Screenshot files don't: they are swapped in the browser. */
export function planHash(plan: BakePlan): string {
  const json = JSON.stringify(plan, (key, value) => (key === "image" ? undefined : value));
  return createHash("sha256").update(json).digest("hex").slice(0, 16);
}

/** One room in Blender's axes. */
function bakeRoom(room: Room) {
  const { id } = room;
  const inner = innerBox(room);
  const panel = panelSolid(room);
  const slots = Object.entries(SLOTS).filter(([, slot]) => slot.room === id);
  return {
    id,
    ...inner,
    height: room.height,
    finish: FINISHES[id],
    skylights: SKYLIGHTS.filter((skylight) => skylight.room === id && skylight.kind === "well").map(({ rect, frosted }) => ({
      center: vec2(rect),
      size: [round(rect.w), round(rect.d)] as Vec2,
      well: WELL_DEPTH,
      frosted: frosted ?? false,
    })),
    pyramid:
      id === "hall"
        ? { center: vec2(PYRAMID), base: PYRAMID.base, apex: PYRAMID.apex, bays: PYRAMID.bays }
        : null,
    openings: openingsOf(room, inner),
    panel: panel && { center: vec2(panel), size: [round(panel.w), round(panel.d)] as Vec2, height: panel.height },
    wallText: wallTextOf(room),
    exhibits: slots.filter(([exhibitId]) => !PIECES.includes(exhibitId)).map(([exhibitId]) => bakeExhibit(exhibitId)),
    floorPieces: slots
      .filter(([, slot]) => slot.wall === "floor")
      .map(([exhibitId, slot]) => {
        const rect = footprint(room, slot);
        return { id: exhibitId, center: vec2(rect), size: [round(rect.w), round(rect.d)] as Vec2, height: DAIS.height };
      }),
    sculptures: slots.filter(([exhibitId]) => PIECES.includes(exhibitId)).map(([exhibitId]) => bakeSculpture(exhibitId)),
    ...(id === "contributors" ? bakePeople(room) : { portraits: [], slab: null, cards: [] }),
    props: propsOf(id),
  };
}

/** The contributors' portraits with the empty frame, the slab of names and the lettering on the skyline's plinth. */
function bakePeople(room: Room) {
  const { rect } = SKYLINE;
  const names = slotPose(room, NAMES_WALL);
  const side = (mesh: string, sign: 1 | -1) => {
    const normal = { x: -room.axis.z * sign, z: room.axis.x * sign };
    const pose = { x: rect.x + (normal.x * rect.w) / 2, y: 0, z: rect.z + (normal.z * rect.d) / 2, rotationY: 0, normal };
    return { mesh, ...card(pose, 0, SKYLINE_TEXT.centre), size: [SKYLINE_TEXT.width, SKYLINE_TEXT.height] };
  };
  return {
    portraits: [
      ...PORTRAITS.map((slot, index) => bakePortrait(slot, portraitName(index + 1), portraitTextName(index + 1))),
      { ...bakePortrait(EMPTY_FRAME, PEOPLE_CARDS.emptyFrame, PEOPLE_CARDS.emptyFrameText), blank: true },
    ],
    slab: {
      ...card(names, 0, names.y),
      mesh: PEOPLE_CARDS.names,
      size: NAMES_WALL.size,
      wash: washOf(names, NAMES_WALL.size, room, SLAB_EDGE, SLAB_LIGHT),
    },
    cards: [side(PEOPLE_CARDS.skylineLeft, -1), side(PEOPLE_CARDS.skylineRight, 1)],
  };
}

/** A framed portrait on a wall: a square picture over the card its name is lettered on. */
function bakePortrait(slot: Slot, mesh: string, textMesh: string) {
  const { moulding, picture, lettering } = layoutPortrait(slot.size);
  return {
    ...frameOf(slot, moulding),
    parts: [{ mesh, rect: rectOf(picture), inset: false, image: null }],
    lettering: { mesh: textMesh, rect: rectOf(lettering) },
  };
}

/** The room's doorways: archways between rooms, and closed doors where a wing isn't open yet or the street is. */
function openingsOf(room: Room, inner: Inner) {
  if (room.id !== "hall") return [opening(inner, `arch-${room.id}`, room.door, "hall", { reveal: true, closed: false })];
  return [
    opening(inner, "entrance", room.door, "outside", { reveal: true, closed: true, ...ENTRANCE }),
    ...GALLERIES.map((id) => {
      const closed = CLOSED_WINGS.includes(id);
      return { ...opening(inner, `arch-${id}`, ROOMS[id].door, id, { reveal: closed, closed }), sign: signText(id) };
    }),
  ];
}

/** A framed print on a wall, with the screenshots in it and its label. */
function bakeExhibit(id: string) {
  const slot = SLOTS[id];
  const pose = slotPose(ROOMS[slot.room], slot);
  const artwork = EXHIBITS.find((exhibit) => exhibit.id === id)?.artwork ?? null;
  const { parts } = layoutFrame(artwork, slot.size);
  return {
    id,
    ...frameOf(slot, MOULDING, id === MONA_LISA_ID ? MONA_LISA_LIGHT : 1),
    parts: parts.map((part) => {
      const shot = artwork?.parts.find((candidate) => candidate.name === part.name);
      return {
        mesh: canvasName(id, part.name),
        rect: rectOf(part),
        inset: part.inset,
        image: shot ? `public${shot.src}` : null,
      };
    }),
    label: { mesh: labelName(id), ...card(pose, slot.size[0] / 2 + LABEL.gap + LABEL.width / 2, LABEL.centre), size: [LABEL.width, LABEL.height] },
  };
}

/** A frame on a wall with its picture light and its wash, both `bright` times as bright as usual. */
function frameOf(slot: Slot, moulding: number, bright = 1) {
  const pose = slotPose(ROOMS[slot.room], slot);
  const [width, height] = slot.size;
  return {
    ...card(pose, 0, pose.y),
    size: slot.size,
    moulding: round(moulding),
    light: {
      from: outFrom(pose, PICTURE_LIGHT.out, pose.y + height / 2 + PICTURE_LIGHT.above),
      target: vec3(pose),
      power: round(PICTURE_LIGHT.wattsPerM2 * width * height * bright),
      color: PICTURE_LIGHT.color,
    },
    wash: washOf(pose, slot.size, ROOMS[slot.room], moulding, bright),
  };
}

/** The spot near the ceiling that lights a `size` rectangle on a wall evenly, but for its outer `edge` metres, where it fades. */
function washOf(pose: SlotPose, size: [number, number], room: Room, edge: number, bright = 1) {
  const height = room.height - WASH.below;
  const out = (height - pose.y) * Math.tan((WASH.angle * Math.PI) / 180);
  const { spill, fade, light, color } = WASH;
  return { from: outFrom(pose, out, height), size, edge: round(edge), spill, fade, light: light * bright, color };
}

/** The point `out` metres from the wall in front of `pose` and `height` up. */
function outFrom(pose: SlotPose, out: number, height: number): Vec3 {
  return vec3({ x: pose.x + pose.normal.x * out, y: height, z: pose.z + pose.normal.z * out });
}

/** A rectangle in a frame as [x, y, w, h]. */
function rectOf({ x, y, w, h }: Box): number[] {
  return [x, y, w, h].map(round);
}

/** Where a 3D piece goes, for the sculpture builders: the top of the stone it stands on, its heading and height limit. */
function bakeSculpture(id: string) {
  const slot = SLOTS[id];
  const stand = standOf(id);
  return {
    id,
    room: slot.room,
    center: vec2(stand),
    size: slot.size,
    heading: degrees(slotPose(ROOMS[slot.room], slot).rotationY),
    base: stand.height,
    maxHeight: slot.wall === "floor" ? DAIS.maxHeight : WALL_PLINTH.maxHeight,
  };
}

/** The card for a room's introduction: on the back of its entrance panel, or on its door wall. The hall has none. */
function wallTextOf(room: Room) {
  if (room.id === "hall") return null;
  const { v, width, height, centre } = room.panel ? { v: 0, ...WALL_TEXT } : PEOPLE_TEXT;
  const at = toWorld(room, room.panel ? room.panel.u + PANEL_THICKNESS / 2 : WALL_THICKNESS / 2, v);
  const pose = { x: at.x, y: 0, z: at.z, rotationY: 0, normal: room.axis };
  return { mesh: wallTextName(room.id), ...card(pose, 0, centre), size: [width, height] };
}

/** A card on the wall `pose` stands on: `along` metres to the viewer's right of it and centred `height` up. */
function card(pose: SlotPose, along: number, height: number) {
  const right = { x: pose.normal.z, z: -pose.normal.x };
  return {
    center: vec3({ x: pose.x + right.x * along, y: height, z: pose.z + right.z * along }),
    normal: [round(pose.normal.x), round(-pose.normal.z), 0] as Vec3,
    // The viewer's right, facing the wall.
    right: [round(right.x), round(-right.z), 0] as Vec3,
  };
}

/** Benches, the desk, plinths, rope barriers and scanned models in a room. */
function propsOf(id: RoomId) {
  return [
    ...BENCHES.filter((bench) => bench.room === id).map((bench) => ({
      type: "bench",
      pos: vec2(bench),
      rot: degrees(bench.facing),
      size: [BENCH.length, BENCH.depth, BENCH.height],
    })),
    ...(id === "hall"
      ? [{ type: "desk", pos: vec2(INFO_DESK), rot: 0, size: [INFO_DESK.w, INFO_DESK.d, DESK_HEIGHT] }]
      : []),
    ...PLINTHS.filter((plinth) => plinth.room === id).map((plinth) => ({
      type: "plinth",
      pos: vec2(plinth),
      size: [plinth.w, plinth.d, plinth.height],
      material: plinth.material ?? "marble",
    })),
    ...STANCHIONS.filter((line) => line.room === id).map((line) => ({
      type: "stanchions",
      posts: line.posts.map(vec2),
      open: line.open ?? false,
    })),
    ...MODELS.filter((model) => model.room === id).map((model) => ({
      type: "model",
      asset: model.asset,
      pos: vec3(model),
      rot: degrees(model.heading),
      scale: model.scale,
      lamp: model.lamp ? { power: model.lamp, color: LAMP_COLOR } : null,
    })),
  ];
}

/** The room's inner faces in Blender's axes. */
function innerBox(room: Room): Inner {
  const rect = localRect(room, room.depth / 2, 0, room.depth, room.width);
  const halfW = (rect.w - WALL_THICKNESS) / 2;
  const halfD = (rect.d - WALL_THICKNESS) / 2;
  return {
    x: [round(rect.x - halfW), round(rect.x + halfW)],
    y: [round(-rect.z - halfD), round(-rect.z + halfD)],
  };
}

/** An arched doorway at a point on the wall line. `reveal` marks the side that builds the jambs through the wall. */
function opening(
  inner: Inner,
  id: string,
  at: Point,
  to: RoomId | "outside",
  { reveal, closed, width = ARCH_WIDTH, height = ARCH_HEIGHT }: { reveal: boolean; closed: boolean; width?: number; height?: number },
) {
  return { id, ...wallAt(inner, vec2(at)), width, spring: height - width / 2, shape: "arch", to, reveal, door: closed ? "closed" : null };
}

/** Which wall a doorway on a wall's centre line is in, and its offset along it. */
function wallAt(inner: Inner, [x, y]: Vec2): { wall: Wall; offset: number } {
  const middle = [(inner.x[0] + inner.x[1]) / 2, (inner.y[0] + inner.y[1]) / 2];
  const gaps: [Wall, number][] = [
    ["W", Math.abs(x - inner.x[0])],
    ["E", Math.abs(x - inner.x[1])],
    ["S", Math.abs(y - inner.y[0])],
    ["N", Math.abs(y - inner.y[1])],
  ];
  const [wall] = gaps.reduce((best, gap) => (gap[1] < best[1] ? gap : best));
  const along = { N: x - middle[0], S: middle[0] - x, E: middle[1] - y, W: y - middle[1] }[wall];
  return { wall, offset: round(along) };
}

/** A three.js point in Blender's axes. */
function vec3(point: Vec3Like): Vec3 {
  return [round(point.x), round(-point.z), round(point.y)];
}

/** A three.js floor point in Blender's axes. */
function vec2(point: { x: number; z: number }): Vec2 {
  return [round(point.x), round(-point.z)];
}

/** Radians to degrees, rounded. */
function degrees(radians: number): number {
  return round((radians * 180) / Math.PI);
}

/** Rounded to 0.1 mm, so float noise never changes the hash. */
function round(value: number): number {
  return Math.round(value * 1e4) / 1e4;
}
