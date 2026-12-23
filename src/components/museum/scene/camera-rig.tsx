"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import * as THREE from "three";
import { findExhibit } from "@/data/museum";
import { layoutFrame } from "@/lib/museum/frame-layout";
import { findSight, type Sight } from "@/lib/museum/interest";
import { CAMERA_WALLS, SLOTS, SPAWN, type View } from "@/lib/museum/plan";
import { closeUp, type Detail, type Lens, type Shot, talkShot, tourShot } from "@/lib/museum/shots";
import { rayBoxes } from "@/lib/museum/space";
import { angleDelta } from "@/lib/town/movement";
import { type Focus, type MuseumControls, TAP_SLOP, useMuseum } from "../museum-context";
import { cardCover, panelCover } from "../ui/panel";

/** Nothing closer than this shows, in metres, unless a shot looks past what is in the way. */
export const NEAR = 0.1;
/** A normal lens, for a photographic look. */
const FOV = 45;
const PORTRAIT_FOV = 60;
/** The point the camera turns around: about shoulder height, a little to your right. */
const PIVOT_HEIGHT = 1.45;
const SHOULDER = 0.45;
/** Angle the camera looks down at, in radians. Negative looks up. */
const PITCH = 0.18;
/** When you come in it looks up at the tree instead, and levels out over your first few metres. */
const ARRIVAL = { pitch: -0.12, metres: 4 };
const MIN_PITCH = -0.4;
const MAX_PITCH = 0.85;
// Further back than with a wide lens, so you take up about as much of the frame.
const DISTANCE = 4.5;
const PORTRAIT_DISTANCE = 4.8;
const MIN_DISTANCE = 1.8;
const MAX_DISTANCE = 7.5;
const WHEEL_STEP = 0.1;
/** What a mouse reports for one notch of its wheel, in pixels. */
const WHEEL_NOTCH = 100;
const FOLLOW = 12;
/** Closest the camera comes when a wall is in the way: just enough to keep a direction to look along. */
const NEAREST = 0.1;
/** How far the camera keeps off walls and the floor. */
const CLEARANCE = 0.25;
/** How quickly the camera eases back out once a wall is out of the way. */
const EASE_OUT = 12;
const YAW_PER_PIXEL = 0.005;
const TOUCH_YAW_PER_PIXEL = 0.008;
const PITCH_PER_PIXEL = 0.004;
/** On a tapped walk, the camera swings round behind you once you haven't dragged for this long. */
const RECENTRE_AFTER_MS = 1500;
/** Radians per second. */
const RECENTRE_SPEED = 0.8;
/** With reduced motion it cuts to behind you instead, once you have walked this many radians off its view for this long. */
const CUT = { beyond: 0.4, afterMs: 800 };
const MAX_FRAME = 0.1;
/** Seconds the camera takes to glide from one thing to the next, and longer by this much per metre, up to a limit. */
const GLIDE = { base: 0.7, perMetre: 0.09, longest: 1.8 };
/**
 * Radians per second a 3D piece turns under your eyes, how far off its front it is first seen, and how far you can
 * turn one that stands against a wall.
 */
const ORBIT_SPEED = 0.06;
const ORBIT_START = 0.5;
const ORBIT_LIMIT = 0.9;
/** How quickly the camera comes closer when, as a piece turns, something gets in its way, and goes back out. */
const SETTLE = 3;
/** The first look into the hall, from beside the main doors: the whole tree, star and all. */
const WELCOME: Shot = { position: { x: 3.5, y: 1.9, z: 10.2 }, target: { x: 0, y: 3, z: 0 } };
/** What the card of a tour covers at the bottom: this share of a wide screen, or this many CSS pixels of an upright one. */
const TOUR_CARD = { wide: 0.28, upright: 252 };
const UNCOVERED: Lens["covered"] = { right: 0, bottom: 0 };
/**
 * Half the welcome card's width and the room the tree needs beside it, in CSS pixels. With less room its top shows over
 * the card, which then counts as covering this share of a wide screen or of an upright one.
 */
const WELCOME_CARD = { half: 224, beside: 260, wide: 0.16, upright: 0.36 };

// Scratch objects, so the per-frame work allocates nothing.
const pose = new THREE.PerspectiveCamera();
const head = new THREE.Vector3();
const aside = new THREE.Vector3();
const goal = new THREE.Vector3();
const back = new THREE.Vector3();

/**
 * Third-person camera over your shoulder. Drag to look around, use the wheel to
 * come closer or step back; it pulls in rather than look through a wall.
 * It glides over to what the museum's focus is on, and back behind you after. There, dragging turns a 3D piece.
 * With a `view`, it holds that fixed camera instead, to compare with the bake's reference render.
 */
export function CameraRig({ view }: { view?: View }) {
  const museum = useMuseum();
  const { camera, gl, size } = useThree();
  const portrait = size.width < size.height;
  const fov = view?.fov ?? (portrait ? PORTRAIT_FOV : FOV);
  const [calm] = useState(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const pitch = useRef(calm ? PITCH : ARRIVAL.pitch);
  // How far it has levelled out since you came in, 0 to 1.
  const levelled = useRef(calm ? 1 : 0);
  const distance = useRef(portrait ? PORTRAIT_DISTANCE : DISTANCE);
  // How far out the camera is right now, after pulling in for walls.
  const reach = useRef(distance.current);
  const pivot = useRef(new THREE.Vector3());
  const placed = useRef(false);
  const dragging = useRef(false);
  const lastDrag = useRef(-Infinity);
  // When the camera last looked where you walk.
  const lastAhead = useRef(0);
  const glide = useRef({ focus: null as Focus | null, from: new THREE.PerspectiveCamera(), time: 0, length: 0 });
  // How the picture is framed right now and at the start of the glide: what a panel covers, how near it starts and how wide it is.
  const framing = useRef({ now: { ...UNCOVERED, near: NEAR, fov }, from: { ...UNCOVERED, near: NEAR, fov } });
  // How far from what it looks at the camera stands, and with how wide a lens.
  const stand = useRef({ off: 0, fov });
  // The heading a 3D piece is seen from, from its middle.
  const orbit = useRef(0);

  useLayoutEffect(() => {
    const perspective = camera as THREE.PerspectiveCamera;
    perspective.fov = fov;
    perspective.updateProjectionMatrix();
  }, [camera, fov]);

  useEffect(() => {
    const element = gl.domElement;
    const yaw = museum.yaw;
    let pointer: number | null = null;
    let touch = false;
    let startX = 0;
    let startY = 0;
    let lastX = 0;
    let lastY = 0;

    function handlePointerDown(event: PointerEvent) {
      if (pointer !== null) return;
      pointer = event.pointerId;
      touch = event.pointerType === "touch";
      startX = lastX = event.clientX;
      startY = lastY = event.clientY;
    }
    function handlePointerMove(event: PointerEvent) {
      if (event.pointerId !== pointer) return;
      if (!dragging.current && Math.hypot(event.clientX - startX, event.clientY - startY) <= TAP_SLOP) return;
      dragging.current = true;
      const turn = (event.clientX - lastX) * (touch ? TOUCH_YAW_PER_PIXEL : YAW_PER_PIXEL);
      if (glide.current.focus) orbit.current -= turn;
      else yaw.current -= turn;
      if (!glide.current.focus) pitch.current = THREE.MathUtils.clamp(pitch.current + (event.clientY - lastY) * PITCH_PER_PIXEL, MIN_PITCH, MAX_PITCH);
      lastX = event.clientX;
      lastY = event.clientY;
      lastDrag.current = performance.now();
    }
    function handlePointerEnd(event: PointerEvent) {
      if (event.pointerId === pointer) release();
    }
    function release() {
      pointer = null;
      dragging.current = false;
    }
    function handleWheel(event: WheelEvent) {
      event.preventDefault();
      if (glide.current.focus) return;
      // A mouse sends whole notches, a trackpad many small parts of one.
      const notches = THREE.MathUtils.clamp(event.deltaY / WHEEL_NOTCH, -1, 1);
      distance.current = THREE.MathUtils.clamp(distance.current * (1 + WHEEL_STEP) ** notches, MIN_DISTANCE, MAX_DISTANCE);
    }

    element.addEventListener("pointerdown", handlePointerDown);
    element.addEventListener("wheel", handleWheel, { passive: false });
    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerEnd);
    window.addEventListener("pointercancel", handlePointerEnd);
    window.addEventListener("blur", release);
    return () => {
      element.removeEventListener("pointerdown", handlePointerDown);
      element.removeEventListener("wheel", handleWheel);
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerEnd);
      window.removeEventListener("pointercancel", handlePointerEnd);
      window.removeEventListener("blur", release);
    };
  }, [gl, museum.yaw]);

  useFrame((_, rawDelta) => {
    if (view) {
      camera.position.set(view.position.x, view.position.y, view.position.z);
      camera.lookAt(view.target.x, view.target.y, view.target.z);
      return;
    }
    const delta = Math.min(rawDelta, MAX_FRAME);
    const player = museum.player.current;
    const yaw = museum.yaw;

    const time = performance.now();
    const off = angleDelta(yaw.current, player.heading);
    if (!museum.walk.current || Math.abs(off) < CUT.beyond) lastAhead.current = time;
    // Only on tapped walks: keyboard walks already go where the camera looks.
    const idle = !dragging.current && time - lastDrag.current > RECENTRE_AFTER_MS;
    if (museum.walk.current && idle) {
      const turn = RECENTRE_SPEED * delta;
      if (!calm) yaw.current += THREE.MathUtils.clamp(off, -turn, turn);
      else if (time - lastAhead.current > CUT.afterMs) yaw.current += off;
    }
    const away = THREE.MathUtils.smoothstep(Math.hypot(player.x - SPAWN.x, player.z - SPAWN.z), 0, ARRIVAL.metres);
    if (away > levelled.current) {
      if (pitch.current < PITCH) pitch.current = Math.min(PITCH, pitch.current + (away - levelled.current) * (PITCH - ARRIVAL.pitch));
      levelled.current = away;
    }
    const forwardX = Math.sin(yaw.current);
    const forwardZ = Math.cos(yaw.current);

    // Over the right shoulder, unless a wall on that side is too close.
    head.set(player.x, PIVOT_HEIGHT, player.z);
    aside.set(-forwardZ, 0, forwardX);
    const shoulder = Math.min(SHOULDER, rayBoxes(head, aside, CAMERA_WALLS, SHOULDER + CLEARANCE) - CLEARANCE);
    goal.copy(head).addScaledVector(aside, shoulder);
    const first = !placed.current;
    placed.current = true;
    pivot.current.lerp(goal, first ? 1 : 1 - Math.exp(-FOLLOW * delta));

    const level = Math.cos(pitch.current);
    back.set(-forwardX * level, Math.sin(pitch.current), -forwardZ * level);
    let clear = rayBoxes(pivot.current, back, CAMERA_WALLS, distance.current + CLEARANCE) - CLEARANCE;
    if (back.y < 0) clear = Math.min(clear, (pivot.current.y - CLEARANCE) / -back.y);
    const allowed = Math.max(NEAREST, Math.min(distance.current, clear));
    // Snap in so a wall never comes between you and the camera; ease back out.
    reach.current =
      allowed < reach.current ? allowed : reach.current + (allowed - reach.current) * (1 - Math.exp(-EASE_OUT * delta));

    pose.position.copy(pivot.current).addScaledVector(back, reach.current);
    pose.lookAt(pivot.current);

    const { focus } = museum;
    const state = glide.current;
    const settle = focus === state.focus ? 1 - Math.exp(-SETTLE * delta) : 1;
    if (focus !== state.focus) {
      if (focus?.kind === "look") orbit.current = startAngle(museum, focus);
      state.focus = focus;
      state.from.position.copy(camera.position);
      state.from.quaternion.copy(camera.quaternion);
      framing.current.from = { ...framing.current.now };
      state.time = 0;
      state.length = calm || first ? 0 : Infinity;
    }
    museum.sightline.current = null;
    const covered = coverOf(focus, size);
    let near = NEAR;
    let wide = fov;
    if (focus) {
      if (focus.kind === "look" && !calm && !dragging.current) orbit.current += ORBIT_SPEED * delta;
      const lens = { fov, aspect: size.width / size.height, covered };
      const shot = shotOf(museum, focus, orbit, lens);
      near = Math.max(NEAR, shot.near ?? 0);
      goal.copy(shot.target);
      back.copy(shot.position).sub(goal);
      const at = stand.current;
      at.off += (back.length() - at.off) * settle;
      at.fov += ((shot.fov ?? fov) - at.fov) * settle;
      wide = at.fov;
      pose.position.copy(goal).add(back.setLength(at.off));
      pose.lookAt(goal);
      if (focus.kind !== "welcome") museum.sightline.current = { from: shot.position, to: shot.target };
    }
    if (state.length === Infinity) {
      state.length = Math.min(GLIDE.longest, GLIDE.base + GLIDE.perMetre * camera.position.distanceTo(pose.position));
    }
    state.time += delta;
    const share = state.time < state.length ? THREE.MathUtils.smootherstep(state.time / state.length, 0, 1) : 1;
    camera.position.lerpVectors(state.from.position, pose.position, share);
    camera.quaternion.slerpQuaternions(state.from.quaternion, pose.quaternion, share);

    const { now, from } = framing.current;
    now.right = THREE.MathUtils.lerp(from.right, covered.right, share);
    now.bottom = THREE.MathUtils.lerp(from.bottom, covered.bottom, share);
    now.near = THREE.MathUtils.lerp(from.near, near, share);
    now.fov = THREE.MathUtils.lerp(from.fov, wide, share);
    const perspective = camera as THREE.PerspectiveCamera;
    perspective.near = now.near;
    perspective.fov = now.fov;
    // Moves the middle of the picture to the middle of what no panel covers.
    const { width, height } = size;
    perspective.setViewOffset(width, height, (now.right / 2) * width, (now.bottom / 2) * height, width, height);
  });

  return null;
}

/** What a panel or card covers of the screen while the focus is on something. */
function coverOf(focus: Focus | null, { width, height }: { width: number; height: number }): Lens["covered"] {
  switch (focus?.kind) {
    case "welcome":
      return width / 2 - WELCOME_CARD.half < WELCOME_CARD.beside
        ? { right: 0, bottom: width > height ? WELCOME_CARD.wide : WELCOME_CARD.upright }
        : { right: 0.5 + WELCOME_CARD.half / width, bottom: 0 };
    case "look":
      return panelCover(width, height);
    case "tour":
      return cardCover(width, height, width > height ? TOUR_CARD.wide : TOUR_CARD.upright / height);
    case "talk":
      // The face is over a card at the bottom as it is.
      return cardCover(width, height, 0);
    default:
      return UNCOVERED;
  }
}

/** The camera for what the focus is on. */
function shotOf({ player, crowd }: MuseumControls, focus: Focus, orbit: { current: number }, lens: Lens): Shot {
  switch (focus.kind) {
    case "welcome":
      return WELCOME;
    case "talk": {
      const other = crowd.actor(focus.id);
      return talkShot(player.current, other, other.seated);
    }
    case "tour":
      return tourShot(focus.stop.sight!, focus.stop.guide, focus.stop.you, lens);
    case "look": {
      const sight = findSight(focus.at)!;
      if (sight.normal) orbit.current = nearFront(sight, orbit.current, ORBIT_LIMIT);
      return closeUp(sight, lens, orbit.current, detailOf(focus));
    }
  }
}

/** The heading a piece is first seen from: its front, a little from the side you stand on. */
function startAngle({ player }: MuseumControls, { at }: Extract<Focus, { kind: "look" }>): number {
  const sight = findSight(at)!;
  return nearFront(sight, Math.atan2(player.current.x - sight.centre.x, player.current.z - sight.centre.z), ORBIT_START);
}

/** `angle` brought within `limit` radians of the piece's front. */
function nearFront({ front }: Sight, angle: number, limit: number): number {
  return front + THREE.MathUtils.clamp(angleDelta(front, angle), -limit, limit);
}

/** The screenshot of an exhibit the camera is on, or undefined for the whole frame. */
function detailOf({ at, part }: Extract<Focus, { kind: "look" }>): Detail | undefined {
  if (at.kind !== "exhibit" || part === null) return undefined;
  return layoutFrame(findExhibit(at.id)!.artwork, SLOTS[at.id].size).parts[part];
}
