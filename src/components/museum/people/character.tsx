"use client";

import { type ThreeEvent, useFrame } from "@react-three/fiber";
import { type MutableRefObject, useEffect, useLayoutEffect, useRef } from "react";
import * as THREE from "three";
import type { Actor } from "@/lib/museum/crowd";
import { CAMERA_WALLS } from "@/lib/museum/plan";
import { rayBoxes } from "@/lib/museum/space";
import { type MuseumControls, TAP_SLOP, useMuseum } from "../museum-context";
import { MANIFEST } from "../render/manifest";
import { useCursor } from "../use-cursor";
import { inTheWay } from "./in-the-way";
import { BlobShadow, footDown, usePerson } from "./person";
import { holdPhone, takeAway, wearHeadphones } from "./props";

/** Clips they need the phone for. */
const WITH_PHONE = ["take_picture", "phone"];
/** Clips that end somewhere else than they start: the next one takes over at once. */
const CARRIES_OVER = ["sit_down", "stand_up"];
/** Per second: how fast someone in the camera's way dissolves. */
const FADE_RATE = 4;
/** Whoever talks to you gets this many times the light around them, so you can read their face, eased in at this rate. */
const SPOTLIGHT = 1.7;
const LIFT_RATE = 3;
/** How far a gait may speed up or slow down to match the ground covered. */
const TIME_SCALE: [number, number] = [0.5, 1.3];
const FOOTSTEP = 0.3;
/** Someone's size for the view test: roomy, so their shadow doesn't pop. */
const BOUNDS_RADIUS = 2.5;
/** What you tap to talk to someone: width and height. */
const TAP = { width: 0.7, height: 1.85 };

const sphere = new THREE.Sphere(new THREE.Vector3(), BOUNDS_RADIUS);

interface CharacterProps {
  actor: Actor;
  /** What the camera sees this frame. */
  view: MutableRefObject<THREE.Frustum>;
  small: boolean;
  softHair: boolean;
}

/** Someone from the crowd: their body follows what the crowd has them do. Tap them to talk. */
export function Character({ actor, view, small, softHair }: CharacterProps) {
  const museum = useMuseum();
  const person = usePerson(actor.member.avatar, { sets: ["core", "life"], small, softHair });
  const phone = useRef<THREE.Object3D | null>(null);
  const clip = useRef("");
  const foot = useRef(0);
  const point = useCursor();
  const { clips } = MANIFEST.people.clips[MANIFEST.people.avatars[actor.member.avatar].gender];

  useLayoutEffect(() => {
    const given = [holdPhone(person)];
    [phone.current] = given;
    if (actor.member.wears === "headphones") given.push(wearHeadphones(person));
    return () => given.forEach(takeAway);
  }, [person, actor]);

  useEffect(() => {
    const people = museum.people.current;
    people.set(actor.id, actor);
    return () => {
      people.delete(actor.id);
    };
  }, [museum.people, actor]);

  useFrame((_, delta) => {
    const { root, fade, lift } = person;
    root.position.set(actor.x, 0, actor.z);
    root.rotation.y = actor.heading;
    const wanted = blocksView(museum, actor) ? 0 : 1;
    fade.value = THREE.MathUtils.clamp(fade.value + Math.sign(wanted - fade.value) * FADE_RATE * delta, 0, 1);
    lift.value += ((talksToYou(museum, actor) ? SPOTLIGHT : 1) - lift.value) * Math.min(1, LIFT_RATE * delta);
    sphere.center.set(actor.x, 1, actor.z);
    root.visible = fade.value > 0 && inSight(museum, actor) && view.current.intersectsSphere(sphere);

    const speed = clips[actor.clip].speedMps;
    const last = clip.current;
    if (actor.clip !== last) {
      const fadeIn = CARRIES_OVER.includes(last) || last === "" ? 0 : undefined;
      const action = person.play(actor.clip, { fade: fadeIn, sync: Boolean(speed && clips[last]?.speedMps), once: CARRIES_OVER.includes(actor.clip) });
      // Everyone starts at another point of their clip, or a room full of people would breathe in step.
      if (last === "") action.time = action.getClip().duration * Math.abs(Math.sin(actor.x * 7 + actor.z * 13));
      clip.current = actor.clip;
      phone.current!.visible = WITH_PHONE.includes(actor.clip);
    }
    if (!speed) return;
    const action = person.play(actor.clip);
    action.timeScale = THREE.MathUtils.clamp(actor.pace / speed, ...TIME_SCALE);
    const down = footDown(action);
    if (root.visible && down !== foot.current) museum.sound.footstep(actor, FOOTSTEP);
    foot.current = down;
  });

  function handleClick(event: ThreeEvent<MouseEvent>) {
    if (event.delta > TAP_SLOP || person.fade.value < 1) return;
    const { origin, direction } = event.ray;
    if (rayBoxes(origin, direction, CAMERA_WALLS, event.distance) < event.distance) return;
    event.stopPropagation();
    museum.use({ kind: "person", id: actor.id });
  }

  return (
    <primitive object={person.root}>
      <BlobShadow radius={0.4} />
      <mesh visible={false} position-y={TAP.height / 2} onClick={handleClick} {...point}>
        <boxGeometry args={[TAP.width, TAP.height, TAP.width]} />
      </mesh>
    </primitive>
  );
}

function talksToYou({ focus }: MuseumControls, actor: Actor): boolean {
  return (focus?.kind === "talk" && focus.id === actor.id) || (focus?.kind === "tour" && actor.member.role === "guide");
}

/** Whether they stand between the camera and what it looks at up close. */
function blocksView(museum: MuseumControls, actor: Actor): boolean {
  return !talksToYou(museum, actor) && inTheWay(museum.sightline.current, actor);
}

/** False for people in another wing than you: the hall lies in between. */
function inSight({ roomNow }: MuseumControls, actor: Actor): boolean {
  return roomNow.current === actor.room || roomNow.current === "hall" || actor.room === "hall";
}
