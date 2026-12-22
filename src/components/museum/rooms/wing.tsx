"use client";

import { type ComponentType, useMemo } from "react";
import * as THREE from "three";
import { DYNAMIC } from "@/components/town/kit/batched";
import { getGlowTexture } from "@/components/town/kit/light-pool";
import { Block } from "@/components/town/kit/shapes";
import type { Release } from "@/data/museum";
import { footprint, innerFaces, type Room } from "@/lib/museum/space";
import { ROOMS, SLOTS } from "../floor-plan";
import { gilt, glowing, polished } from "../materials";
import { Benches, RoomShell } from "./room-shell";

const PLINTH = { height: 0.32, band: 0.04, stone: "#cdbfab" };

/** Jukebox neon over the spring wing's end wall: three arcs, outermost first. */
const NEON = [
  { color: "#ff5c9d", width: 5.7, rise: 2.7 },
  { color: "#ffb24a", width: 5.45, rise: 2.48 },
  { color: "#43e5c0", width: 5.2, rise: 2.26 },
];
const NEON_FOOT = 3.45;
const NEON_TUBE = 0.04;
const NEON_GLOW = 2.4;
const NEON_WASH = { color: "#ff9fb8", opacity: 0.32, width: 15, height: 7.5, y: 4.4 };
const NEON_SPILL = { color: "#ffb0c4", opacity: 0.16, width: 12, depth: 6 };

/** Touches that give a wing its season, beyond its colours. */
const ACCENTS: Partial<Record<Release, ComponentType<{ room: Room }>>> = {
  "2.8": JukeboxNeon,
};

/** One wing: its shell, benches, a plinth under each piece that stands on the floor, and its season's accents. */
export function Wing({ release }: { release: Release }) {
  const room = ROOMS[release];
  const Accents = ACCENTS[release];
  const floorSlots = Object.entries(SLOTS).filter(([, slot]) => slot.room === release && slot.wall === "floor");
  return (
    <>
      <RoomShell room={room} />
      <Benches room={release} />
      {floorSlots.map(([id, slot]) => {
        const rect = footprint(room, slot);
        return (
          <group key={id} position={[rect.x, 0, rect.z]}>
            <Block size={[rect.w, PLINTH.height, rect.d]} material={polished(PLINTH.stone)} />
            <Block position={[0, PLINTH.height - PLINTH.band * 2, 0]} size={[rect.w + 0.02, PLINTH.band, rect.d + 0.02]} material={gilt} />
          </group>
        );
      })}
      {Accents && <Accents room={room} />}
    </>
  );
}

/** Neon arcs over the end wall, washing it and the floor below in a warm pink. */
function JukeboxNeon({ room }: { room: Room }) {
  const face = innerFaces(room, [], ["end"]).walls[0];
  const arcs = useMemo(() => NEON.map((arc) => ({ ...arc, geometry: arcGeometry(arc.width, arc.rise) })), []);
  const wash = useMemo(() => glowMaterial(NEON_WASH.color, NEON_WASH.opacity), []);
  const spill = useMemo(() => glowMaterial(NEON_SPILL.color, NEON_SPILL.opacity), []);

  return (
    <group position={[face.x, 0, face.z]} rotation={[0, face.rotationY, 0]}>
      {arcs.map((arc) => (
        <mesh key={arc.color} position={[0, NEON_FOOT, 0.09]} geometry={arc.geometry} material={glowing(arc.color, NEON_GLOW)} />
      ))}
      <group userData={DYNAMIC}>
        <mesh position={[0, NEON_WASH.y, 0.05]} material={wash} renderOrder={2}>
          <planeGeometry args={[NEON_WASH.width, NEON_WASH.height]} />
        </mesh>
        <mesh position={[0, 0.03, NEON_SPILL.depth / 2]} rotation={[-Math.PI / 2, 0, 0]} material={spill} renderOrder={2}>
          <planeGeometry args={[NEON_SPILL.width, NEON_SPILL.depth]} />
        </mesh>
      </group>
    </group>
  );
}

/** A half ellipse of tube, `width` either side of its middle and `rise` high, standing on y = 0. */
function arcGeometry(width: number, rise: number): THREE.TubeGeometry {
  const curve = new THREE.CatmullRomCurve3(
    Array.from({ length: 33 }, (_, index) => {
      const angle = (index / 32) * Math.PI;
      return new THREE.Vector3(Math.cos(angle) * width, Math.sin(angle) * rise, 0);
    }),
  );
  return new THREE.TubeGeometry(curve, 96, NEON_TUBE, 8);
}

/** Soft additive light, for washes on walls and floors. */
function glowMaterial(color: string, opacity: number): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    map: getGlowTexture(),
    color,
    transparent: true,
    opacity,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
}
