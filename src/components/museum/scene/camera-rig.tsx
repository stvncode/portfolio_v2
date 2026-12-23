"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import * as THREE from "three";
import { CAMERA_WALLS, type View } from "@/lib/museum/plan";
import { rayBoxes } from "@/lib/museum/space";
import { angleDelta } from "@/lib/town/movement";
import { TAP_SLOP, useMuseum } from "../museum-context";

/** A normal lens, for a photographic look. */
const FOV = 45;
const PORTRAIT_FOV = 60;
/** The point the camera turns around: about shoulder height, a little to your right. */
const PIVOT_HEIGHT = 1.45;
const SHOULDER = 0.45;
/** Angle the camera looks down at, in radians. Negative looks up. */
const PITCH = 0.18;
const MIN_PITCH = -0.4;
const MAX_PITCH = 0.85;
// Further back than with a wide lens, so you take up about as much of the frame.
const DISTANCE = 4.5;
const PORTRAIT_DISTANCE = 4.8;
const MIN_DISTANCE = 1.8;
const MAX_DISTANCE = 7.5;
const WHEEL_STEP = 0.1;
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
const MAX_FRAME = 0.1;

// Scratch vectors, so the per-frame work allocates nothing.
const head = new THREE.Vector3();
const aside = new THREE.Vector3();
const goal = new THREE.Vector3();
const back = new THREE.Vector3();

/**
 * Third-person camera over your shoulder. Drag to look around, use the wheel to
 * come closer or step back; it pulls in rather than look through a wall.
 * With a `view`, it holds that fixed camera instead, to compare with the bake's reference render.
 */
export function CameraRig({ view }: { view?: View }) {
  const museum = useMuseum();
  const { camera, gl, size } = useThree();
  const portrait = size.width < size.height;
  const pitch = useRef(PITCH);
  const distance = useRef(portrait ? PORTRAIT_DISTANCE : DISTANCE);
  // How far out the camera is right now, after pulling in for walls.
  const reach = useRef(distance.current);
  const pivot = useRef(new THREE.Vector3());
  const placed = useRef(false);
  const dragging = useRef(false);
  const lastDrag = useRef(-Infinity);
  const [recentres] = useState(() => !window.matchMedia("(prefers-reduced-motion: reduce)").matches);

  useLayoutEffect(() => {
    const perspective = camera as THREE.PerspectiveCamera;
    perspective.fov = view?.fov ?? (portrait ? PORTRAIT_FOV : FOV);
    perspective.updateProjectionMatrix();
  }, [camera, portrait, view]);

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
      yaw.current -= (event.clientX - lastX) * (touch ? TOUCH_YAW_PER_PIXEL : YAW_PER_PIXEL);
      pitch.current = THREE.MathUtils.clamp(pitch.current + (event.clientY - lastY) * PITCH_PER_PIXEL, MIN_PITCH, MAX_PITCH);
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
      const factor = event.deltaY > 0 ? 1 + WHEEL_STEP : 1 - WHEEL_STEP;
      distance.current = THREE.MathUtils.clamp(distance.current * factor, MIN_DISTANCE, MAX_DISTANCE);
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

    // Only on tapped walks: keyboard walks already go where the camera looks.
    const idle = !dragging.current && performance.now() - lastDrag.current > RECENTRE_AFTER_MS;
    if (recentres && museum.target.current && idle) {
      const turn = RECENTRE_SPEED * delta;
      yaw.current += THREE.MathUtils.clamp(angleDelta(yaw.current, player.heading), -turn, turn);
    }
    const forwardX = Math.sin(yaw.current);
    const forwardZ = Math.cos(yaw.current);

    // Over the right shoulder, unless a wall on that side is too close.
    head.set(player.x, PIVOT_HEIGHT, player.z);
    aside.set(-forwardZ, 0, forwardX);
    const shoulder = Math.min(SHOULDER, rayBoxes(head, aside, CAMERA_WALLS, SHOULDER + CLEARANCE) - CLEARANCE);
    goal.copy(head).addScaledVector(aside, shoulder);
    if (placed.current) {
      pivot.current.lerp(goal, 1 - Math.exp(-FOLLOW * delta));
    } else {
      pivot.current.copy(goal);
      placed.current = true;
    }

    const level = Math.cos(pitch.current);
    back.set(-forwardX * level, Math.sin(pitch.current), -forwardZ * level);
    let clear = rayBoxes(pivot.current, back, CAMERA_WALLS, distance.current + CLEARANCE) - CLEARANCE;
    if (back.y < 0) clear = Math.min(clear, (pivot.current.y - CLEARANCE) / -back.y);
    const allowed = Math.max(NEAREST, Math.min(distance.current, clear));
    // Snap in so a wall never comes between you and the camera; ease back out.
    reach.current =
      allowed < reach.current ? allowed : reach.current + (allowed - reach.current) * (1 - Math.exp(-EASE_OUT * delta));

    camera.position.copy(pivot.current).addScaledVector(back, reach.current);
    camera.lookAt(pivot.current);
  });

  return null;
}
