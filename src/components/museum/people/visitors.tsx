"use client";

import { useFrame } from "@react-three/fiber";
import { Suspense, useLayoutEffect, useRef } from "react";
import * as THREE from "three";
import type { FigureMotion } from "@/components/town/kit/figure";
import { BENCHES, BOUNDS, OBSTACLES, ROOMS, SLOTS } from "@/lib/museum/plan";
import { type ViewSpot, viewingSpots } from "@/lib/museum/space";
import { followPath, stepWalker, type Walker } from "@/lib/museum/walker";
import type { Rect } from "@/lib/town/movement";
import type { Point } from "@/lib/town/pathfinding";
import { MANIFEST } from "../render/manifest";
import { Prepared } from "../render/prepared";
import { BlobShadow, usePerson } from "./person";

/** Someone in the museum doing one thing: standing on a spot, or walking a loop. */
interface Visit {
  avatar: string;
  clip: string;
  spot?: ViewSpot;
  loop?: Point[];
  /** Holds a phone, to take a picture with. */
  phone?: boolean;
}

const RADIUS = 0.3;
const LOOP_POINTS = 12;
/** Sitting people perch a little back from the middle of the bench. */
const SEAT_BACK = 0.06;
/** A phone in the right hand, in the hand bone's frame: found from take_picture's pose with both hands framing the shot. */
const PHONE = {
  bone: "Bip01_R_Hand",
  position: [0.103, 0.111, 0.02],
  quaternion: [-0.0269, -0.0052, 0.5735, 0.8187],
  size: [0.155, 0.075, 0.008],
} as const;

/** For now everyone keeps to one thing; the crowd that picks what to do comes later. */
const VISITS: Visit[] = [
  { avatar: "Male_Adult_08", clip: "stroll", loop: ellipse(0, 0.5, 7, 4) },
  { avatar: "Business_Female_01", clip: "take_picture", spot: spotAt("party-mode-dashboard", 0), phone: true },
  { avatar: "Female_Adult_14", clip: "sit", spot: seat(2) },
  { avatar: "Male_Adult_03", clip: "look_around", spot: spotAt("new-sources-speakers", 2) },
];

interface VisitorsProps {
  count: number;
  small: boolean;
  softHair: boolean;
  /** Post-processing is on. */
  post: boolean;
}

/** Where the visitors who stay put stand or sit, so you walk round them. */
export const VISITOR_FOOTPRINTS: Rect[] = VISITS.flatMap(({ spot }) => (spot ? [{ x: spot.x, z: spot.z, w: RADIUS * 2, d: RADIUS * 2 }] : []));

/** The visitors, each loading on its own and showing once they can draw without a hitch. */
export function Visitors({ count, small, softHair, post }: VisitorsProps) {
  return (
    <>
      {VISITS.slice(0, count).map((visit, index) => (
        <Suspense key={visit.avatar} fallback={null}>
          <Prepared post={post}>
            <Visitor visit={visit} index={index} small={small} softHair={softHair} />
          </Prepared>
        </Suspense>
      ))}
    </>
  );
}

/** One visitor, on their spot or walking their loop. */
function Visitor({ visit, index, small, softHair }: { visit: Visit; index: number; small: boolean; softHair: boolean }) {
  const person = usePerson(visit.avatar, { sets: ["core", "life"], small, softHair });
  const start = visit.spot ?? { ...visit.loop![0], facing: 0 };
  const walker = useRef<Walker>({ x: start.x, z: start.z, heading: start.facing });
  const path = useRef<Point[]>([]);
  const motion = useRef<FigureMotion>({ phase: 0, speed: 0 });
  const { clips } = MANIFEST.people.clips[MANIFEST.people.avatars[visit.avatar].gender];

  useLayoutEffect(() => {
    const action = person.play(visit.clip, { fade: 0 });
    // Out of step with each other, as people are.
    action.time = action.getClip().duration * ((index * 0.37) % 1);
    person.root.position.set(walker.current.x, 0, walker.current.z);
    person.root.rotation.y = walker.current.heading;
    if (!visit.phone) return;
    const held = phone();
    person.hold(PHONE.bone, held);
    return () => {
      held.removeFromParent();
      held.geometry.dispose();
    };
  }, [person, visit, index]);

  useFrame((_, delta) => {
    if (!visit.loop) return;
    if (path.current.length === 0) path.current = visit.loop.slice();
    const move = followPath(walker.current, path.current, (clips[visit.clip].speedMps ?? 0) * delta);
    stepWalker(walker.current, motion.current, move, RADIUS, OBSTACLES, BOUNDS, delta);
    person.root.position.set(walker.current.x, 0, walker.current.z);
    person.root.rotation.y = walker.current.heading;
  });

  return (
    <primitive object={person.root}>
      <BlobShadow radius={0.4} />
    </primitive>
  );
}

/** A phone in landscape, its screen (+z) toward whoever holds it up: a dark body and a lit camera view. */
function phone(): THREE.Mesh {
  const body = new THREE.MeshStandardMaterial({ color: 0x0b0b0c, roughness: 0.3, metalness: 0.6 });
  const screen = new THREE.MeshStandardMaterial({ color: 0x000000, roughness: 0.1, emissive: 0xb8c4cc, emissiveIntensity: 0.8 });
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(...PHONE.size), [body, body, body, body, screen, body]);
  mesh.position.set(...PHONE.position);
  mesh.quaternion.set(...PHONE.quaternion);
  return mesh;
}

/** One of an exhibit's viewing spots. */
function spotAt(exhibit: string, index: number): ViewSpot {
  const slot = SLOTS[exhibit];
  return viewingSpots(ROOMS[slot.room], slot)[index];
}

/** Sitting on one of the plan's benches, facing the way it faces. */
function seat(bench: number): ViewSpot {
  const { x, z, facing } = BENCHES[bench];
  return { x: x - Math.sin(facing) * SEAT_BACK, z: z - Math.cos(facing) * SEAT_BACK, facing };
}

/** Points on an ellipse around (x, z), walked anticlockwise seen from above. */
function ellipse(x: number, z: number, radiusX: number, radiusZ: number): Point[] {
  return Array.from({ length: LOOP_POINTS }, (_, index) => {
    const angle = (index / LOOP_POINTS) * Math.PI * 2;
    return { x: x + Math.cos(angle) * radiusX, z: z - Math.sin(angle) * radiusZ };
  });
}
