"use client";

import * as THREE from "three";
import { DYNAMIC } from "@/components/town/kit/batched";
import { solid } from "@/components/town/kit/materials";
import { Block, Box } from "@/components/town/kit/shapes";
import { Sign } from "@/components/town/kit/sign";
import { MUSEUM_TITLE, type Release, RELEASES, type Wing, WINGS } from "@/data/museum";
import { type Face, innerFaces, WALL_THICKNESS } from "@/lib/museum/space";
import { ARCH_HEIGHT, ARCH_WIDTH, CLOSED_WINGS, doorwaysOf, INFO_DESK, ROOMS } from "../floor-plan";
import { brass, bronze, gilt, glowing, MOODS, polished, velvet } from "../materials";
import { Pyramid } from "./pyramid";
import { ARCH_SPRING, ArchSurround, archFill, Benches, RoomShell, STONE } from "./room-shell";
import { Tablet, type TabletLine } from "./tablet";

const HALL = ROOMS.hall;
const MOOD = MOODS.hall;
const SERIF = "Georgia, 'Times New Roman', serif";
/** Lettering cut into the stone tablets: dark bronze, with gilt for the small lines. */
const INK = "#4a3a2a";
const GOLD = "#9c7636";

const PILASTER = { width: 0.78, depth: 0.15, gap: 0.3, top: 10.1 };
/** Main entrance, behind you as you come in. */
const DOORS: Face = { x: HALL.door.x, z: HALL.door.z - WALL_THICKNESS / 2, length: ARCH_WIDTH, rotationY: Math.PI };
const TABLET = { width: 5.2, height: 1.45, depth: 0.08, frame: 0.1, bottom: 7.2 };
const TITLE_TABLET = { width: 6.8, height: 2.2, bottom: 7.25 };
const ARCH_FILL = archFill(WALL_THICKNESS);
const [TITLE, SUBTITLE = ""] = MUSEUM_TITLE.split(":").map((part) => part.trim());
const TITLE_LINES: TabletLine[] = [
  { text: TITLE.toUpperCase(), style: "500", size: 0.5, color: INK, y: 0.3, tracking: 0.12 },
  { text: SUBTITLE, style: "italic 400", size: 0.34, color: GOLD, y: -0.42 },
];
const WING_LINES = new Map(WINGS.map((wing) => [wing.release, wingLines(wing)]));

const DESK = {
  wood: "#5a3d2a",
  front: "#7a5a3f",
  marble: "#ece5d8",
  height: 1.02,
  slab: 0.07,
};

/** Each season's colour, on the banners beside its archway and its leaflet on the desk. */
const SEASONS: Record<Release, string> = { "2.8": "#5c9b7d", "2.9": "#3a7ba0", "2.10": "#bd632d", "2.11": "#2c426e" };
/** Hung from a brass rod under the string course, clear of the pilasters. `offset` is from the archway's middle. */
const BANNER = { width: 1.4, height: 3.8, notch: 0.42, top: 6.2, offset: 5, depth: 0.03, stand: 0.08, inset: 0.13 };
const BANNER_GEOMETRY = bannerGeometry();

const ROPE = { height: 0.92, sag: 0.3, inset: 0.25, radius: 0.035 };
const ROPE_REACH = ARCH_WIDTH / 2 - ROPE.inset;
const ROPE_GEOMETRY = new THREE.TubeGeometry(
  new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(-ROPE_REACH, ROPE.height, 0),
    new THREE.Vector3(0, ROPE.height - ROPE.sag * 2, 0),
    new THREE.Vector3(ROPE_REACH, ROPE.height, 0),
  ),
  24,
  ROPE.radius,
  8,
);

/** The entrance hall: shell, pyramid, pilasters, doors, signage, the info desk, benches and ropes. */
export function Hall() {
  const openings = [...innerFaces(HALL, doorwaysOf(HALL)).doors, DOORS];
  return (
    <>
      <RoomShell room={HALL} />
      <Pyramid />
      <CeilingBeams />
      {RELEASES.map((release) => (
        <ArchFill key={release} release={release} />
      ))}
      {openings.flatMap((face) => [-1, 1].map((side) => <Pilaster key={`${face.x}:${face.z}:${side}`} face={face} side={side} />))}
      <MainDoors />
      {RELEASES.map((release) => (
        <WingTablet key={release} release={release} />
      ))}
      {RELEASES.map((release) => (
        <Banners key={release} release={release} />
      ))}
      <TitleTablet />
      <InfoDesk />
      <Benches room="hall" />
      {CLOSED_WINGS.map((release) => (
        <ClosedRope key={release} release={release} />
      ))}
    </>
  );
}

/** The stone over an archway: the square lintel and the curve under it. Rendered once, from the hall. */
function ArchFill({ release }: { release: Release }) {
  const { door, axis } = ROOMS[release];
  return (
    <group position={[door.x, 0, door.z]} rotation={[0, Math.atan2(axis.x, axis.z), 0]}>
      <Box
        position={[0, (ARCH_HEIGHT + HALL.height) / 2, 0]}
        size={[ARCH_WIDTH, HALL.height - ARCH_HEIGHT, WALL_THICKNESS]}
        color={STONE}
      />
      <mesh position={[0, 0, -WALL_THICKNESS / 2]} geometry={ARCH_FILL} material={solid(STONE)} />
    </group>
  );
}

/** A pilaster beside an opening in the hall wall, on its left (-1) or right (1). */
function Pilaster({ face, side }: { face: Face; side: number }) {
  const offset = side * (ARCH_WIDTH / 2 + 0.34 + PILASTER.gap + PILASTER.width / 2);
  return (
    <group position={[face.x, 0, face.z]} rotation={[0, face.rotationY, 0]}>
      <group position={[offset, 0, 0]}>
        <Block position={[0, 0, PILASTER.depth / 2]} size={[PILASTER.width, PILASTER.top, PILASTER.depth]} color={MOOD.trim} />
        <Block position={[0, 0, 0.12]} size={[PILASTER.width + 0.16, 0.5, 0.24]} color={MOOD.skirting} />
        <Block position={[0, 0.5, 0.1]} size={[PILASTER.width + 0.08, 0.1, 0.2]} color={MOOD.trim} />
        <Box position={[0, PILASTER.top - 0.7, 0.17]} size={[PILASTER.width + 0.04, 0.05, 0.05]} material={gilt} />
        <Block position={[0, PILASTER.top - 0.5, 0.13]} size={[PILASTER.width + 0.2, 0.5, 0.26]} color={MOOD.trim} />
      </group>
    </group>
  );
}

/** Coffered beams across the ceiling, framing the pyramid. */
function CeilingBeams() {
  const depth = 0.55;
  const width = 0.5;
  const y = HALL.height - depth / 2;
  const span = { x: HALL.width - WALL_THICKNESS, z: HALL.depth - WALL_THICKNESS };
  const beamsX = [-10, -5.25, 5.25, 10];
  const beamsZ = [-5.25, 5.25];
  return (
    <>
      {beamsX.map((x) => (
        <Box key={`x${x}`} position={[x, y, 0]} size={[width, depth, span.z]} color={MOOD.trim} />
      ))}
      {beamsZ.map((z) => (
        <Box key={`z${z}`} position={[0, y, z]} size={[span.x, depth, width]} color={MOOD.trim} />
      ))}
    </>
  );
}

/** Tall bronze doors with daylight through their glass, under a fanlight. */
function MainDoors() {
  const leaf = ARCH_WIDTH / 2 - 0.04;
  const daylight = glowing(MOOD.daylight, 1.2);
  return (
    <>
      <ArchSurround face={DOORS} mood={MOOD} />
      <group position={[DOORS.x, 0, DOORS.z]} rotation={[0, DOORS.rotationY, 0]}>
        {[-1, 1].map((side) => (
          <group key={side} position={[side * (ARCH_WIDTH / 4), 0, 0.05]}>
            <Block size={[leaf, ARCH_SPRING, 0.08]} material={bronze} />
            {[-1, 1].map((pane) => (
              <mesh key={pane} position={[pane * leaf * 0.22, ARCH_SPRING * 0.55, 0.045]} material={daylight}>
                <planeGeometry args={[leaf * 0.34, ARCH_SPRING * 0.72]} />
              </mesh>
            ))}
            <Box position={[-side * (leaf / 2 - 0.12), 1.15, 0.08]} size={[0.05, 0.9, 0.05]} material={brass} />
          </group>
        ))}
        <mesh position={[0, ARCH_SPRING, 0.04]} material={daylight}>
          <circleGeometry args={[ARCH_WIDTH / 2 - 0.08, 32, 0, Math.PI]} />
        </mesh>
        {[0.2, 0.4, 0.6, 0.8].map((share) => (
          <Box
            key={share}
            position={[Math.cos(share * Math.PI) * 0.95, ARCH_SPRING + Math.sin(share * Math.PI) * 0.95, 0.06]}
            rotation={[0, 0, share * Math.PI]}
            size={[1.9, 0.05, 0.04]}
            material={bronze}
          />
        ))}
        <Box position={[0, ARCH_SPRING + 0.02, 0.07]} size={[ARCH_WIDTH - 0.1, 0.1, 0.06]} material={bronze} />
      </group>
    </>
  );
}

/** A stone tablet over a wing's archway, with the wing's name cut into it. */
function WingTablet({ release }: { release: Release }) {
  const face = hallSide(release);
  const lines = WING_LINES.get(release);
  const y = TABLET.bottom + TABLET.height / 2;
  if (!lines) return null;
  return (
    <group position={[face.x, 0, face.z]} rotation={[0, face.rotationY, 0]}>
      <Box
        position={[0, y, TABLET.depth / 2]}
        size={[TABLET.width + TABLET.frame * 2, TABLET.height + TABLET.frame * 2, TABLET.depth]}
        color={MOOD.trim}
      />
      <group userData={DYNAMIC}>
        <Tablet lines={lines} width={TABLET.width} height={TABLET.height} background={MOOD.wall} position={[0, y, TABLET.depth + 0.005]} />
      </group>
    </group>
  );
}

/** Velvet banners in a wing's season colour, one each side of its archway, with gilt borders and a ring. */
function Banners({ release }: { release: Release }) {
  const face = hallSide(release);
  const { width, height, notch, depth, inset } = BANNER;
  const fabric = velvet(SEASONS[release]);
  const front = depth + 0.006;
  return (
    <group position={[face.x, 0, face.z]} rotation={[0, face.rotationY, 0]}>
      {[-1, 1].map((side) => (
        <group key={side} position={[side * BANNER.offset, BANNER.top, BANNER.stand]}>
          <mesh geometry={BANNER_GEOMETRY} material={fabric} />
          {[-1, 1].map((edge) => (
            <Box
              key={edge}
              position={[edge * (width / 2 - inset), -height / 2 - 0.05, front]}
              size={[0.045, height - notch - 0.2, 0.012]}
              material={gilt}
            />
          ))}
          <Box position={[0, -inset - 0.1, front]} size={[width - inset * 2 + 0.045, 0.045, 0.012]} material={gilt} />
          <mesh position={[0, -1.15, front]} material={gilt}>
            <torusGeometry args={[0.3, 0.035, 8, 40]} />
          </mesh>
          <mesh position={[0, 0.05, depth / 2]} rotation={[0, 0, Math.PI / 2]} material={brass}>
            <cylinderGeometry args={[0.03, 0.03, width + 0.4, 10]} />
          </mesh>
          {[-1, 1].map((end) => (
            <mesh key={end} position={[end * (width / 2 + 0.22), 0.05, depth / 2]} material={brass}>
              <sphereGeometry args={[0.06, 12, 8]} />
            </mesh>
          ))}
        </group>
      ))}
    </group>
  );
}

/** The collection's name, high on the far wall between the two archways, in a gilt frame. */
function TitleTablet() {
  const face = innerFaces(HALL, [], ["end"]).walls[0];
  const y = TITLE_TABLET.bottom + TITLE_TABLET.height / 2;
  return (
    <group position={[face.x, 0, face.z]} rotation={[0, face.rotationY, 0]}>
      <Box
        position={[0, y, TABLET.depth / 2]}
        size={[TITLE_TABLET.width + TABLET.frame * 2, TITLE_TABLET.height + TABLET.frame * 2, TABLET.depth]}
        material={gilt}
      />
      <group userData={DYNAMIC}>
        <Tablet
          lines={TITLE_LINES}
          width={TITLE_TABLET.width}
          height={TITLE_TABLET.height}
          background={MOOD.wall}
          position={[0, y, TABLET.depth + 0.005]}
        />
      </group>
    </group>
  );
}

/** The welcome desk: walnut, a marble top, a brass lamp and leaflets in the four season colours. Faces the doors. */
function InfoDesk() {
  const { x, z, w, d } = INFO_DESK;
  const marble = polished(DESK.marble);
  const wood = polished(DESK.wood);
  const slats = 9;
  return (
    <group position={[x, 0, z]}>
      <Block position={[0, 0, 0]} size={[w - 0.1, 0.1, d - 0.1]} color="#2e231b" />
      <Block position={[0, 0.1, 0]} size={[w, DESK.height - 0.1, d]} material={wood} />
      {Array.from({ length: slats }, (_, index) => (
        <Block
          key={index}
          position={[-w / 2 + ((index + 0.5) * w) / slats, 0.2, d / 2 + 0.015]}
          size={[w / slats - 0.06, DESK.height - 0.32, 0.03]}
          color={DESK.front}
        />
      ))}
      <Box position={[0, DESK.height - 0.06, d / 2 + 0.02]} size={[w, 0.03, 0.03]} material={brass} />
      <Block position={[0, DESK.height, 0]} size={[w + 0.12, DESK.slab, d + 0.12]} material={marble} />
      <group position={[w / 2 - 0.4, DESK.height + DESK.slab, -0.15]}>
        <Block size={[0.24, 0.03, 0.24]} material={brass} />
        <Block position={[0, 0.03, 0]} size={[0.03, 0.42, 0.03]} material={brass} />
        <mesh position={[0, 0.5, 0]} material={glowing("#ffd9a0", 1.6)}>
          <cylinderGeometry args={[0.1, 0.17, 0.16, 16, 1, true]} />
        </mesh>
      </group>
      {RELEASES.map((release, index) => (
        <Box
          key={release}
          position={[-w / 2 + 0.55 + index * 0.08, DESK.height + DESK.slab + 0.012 + index * 0.006, 0.12 - index * 0.02]}
          rotation={[0, 0.35 - index * 0.22, 0]}
          size={[0.22, 0.008, 0.3]}
          color={SEASONS[release]}
        />
      ))}
      <group userData={DYNAMIC}>
        <Sign
          text="Information"
          position={[0, 0.66, d / 2 + 0.035]}
          width={1.3}
          background={DESK.front}
          color="#e8cf96"
          font={`500 64px ${SERIF}`}
        />
      </group>
    </group>
  );
}

/** Brass posts and a velvet rope across a wing that isn't open yet, with a little sign. */
function ClosedRope({ release }: { release: Release }) {
  const face = hallSide(release);
  // On the wall's centre line, where the rope blocks the way.
  const inside = -WALL_THICKNESS / 2;
  return (
    <group position={[face.x, 0, face.z]} rotation={[0, face.rotationY, 0]}>
      <group position={[0, 0, inside]}>
        {[-ROPE_REACH, ROPE_REACH].map((x) => (
          <group key={x} position={[x, 0, 0]}>
            <mesh position={[0, 0.02, 0]} material={brass}>
              <cylinderGeometry args={[0.17, 0.19, 0.04, 20]} />
            </mesh>
            <mesh position={[0, ROPE.height / 2, 0]} material={brass}>
              <cylinderGeometry args={[0.03, 0.035, ROPE.height, 12]} />
            </mesh>
            <mesh position={[0, ROPE.height + 0.04, 0]} material={brass}>
              <sphereGeometry args={[0.055, 12, 8]} />
            </mesh>
          </group>
        ))}
        <mesh geometry={ROPE_GEOMETRY} material={velvet(MOOD.velvet)} />
        <Box position={[0, ROPE.height - ROPE.sag - 0.3, 0.02]} size={[1.06, 0.34, 0.03]} material={brass} />
        <group userData={DYNAMIC}>
          <Sign
            text="Opening soon"
            position={[0, ROPE.height - ROPE.sag - 0.3, 0.04]}
            width={0.98}
            background={MOOD.velvet}
            color="#f0d9a8"
            font={`italic 500 60px ${SERIF}`}
          />
        </group>
      </group>
    </group>
  );
}

/** The hall's side of a wing's archway, facing into the hall. */
function hallSide(release: Release): Face {
  const { door, axis } = ROOMS[release];
  return {
    x: door.x - (axis.x * WALL_THICKNESS) / 2,
    z: door.z - (axis.z * WALL_THICKNESS) / 2,
    length: ARCH_WIDTH,
    rotationY: Math.atan2(-axis.x, -axis.z),
  };
}

/** A swallow-tailed banner hanging down from its top edge at the origin, facing +z. */
function bannerGeometry(): THREE.ExtrudeGeometry {
  const { width, height, notch, depth } = BANNER;
  const shape = new THREE.Shape()
    .moveTo(-width / 2, -height)
    .lineTo(0, notch - height)
    .lineTo(width / 2, -height)
    .lineTo(width / 2, 0)
    .lineTo(-width / 2, 0)
    .closePath();
  return new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false });
}

/** A wing's name over its archway, with its release and season above it: "2.8 · SPRING". */
function wingLines(wing: Wing): TabletLine[] {
  const season = wing.season.split("(")[0].trim();
  return [
    { text: `${wing.release} · ${season}`.toUpperCase(), style: "600", size: 0.2, color: GOLD, y: 0.36, tracking: 0.3 },
    { text: wing.name.split(":")[0].trim(), style: "500", size: 0.46, color: INK, y: -0.14 },
  ];
}
