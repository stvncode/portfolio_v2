"use client";

import { useFrame } from "@react-three/fiber";
import { useRef } from "react";
import type * as THREE from "three";
import { Figure, type FigureMotion, STEVEN } from "@/components/town/kit/figure";
import { moveDirection, roomAt } from "@/lib/museum/space";
import { followPath, type Move, stepWalker } from "@/lib/museum/walker";
import { BOUNDS, OBSTACLES, PLAYER_RADIUS, ROOMS } from "../floor-plan";
import { useMuseum } from "../museum-context";

const SPEED = 4.8;
const MAX_FRAME = 0.05;
const HEAD_HEIGHT = 1.45;
/** With the camera this close to your head, you would only see the inside of it. */
const HIDE_WITHIN = 1;
const STILL: Move = { x: 0, z: 0, step: 0 };

const KEY_FORWARD = ["arrowup", "w", "z"];
const KEY_BACK = ["arrowdown", "s"];
const KEY_LEFT = ["arrowleft", "a", "q"];
const KEY_RIGHT = ["arrowright", "d"];

/** You: walk with the arrow keys, WASD or ZQSD relative to the camera, or tap the floor. */
export function Player() {
  const museum = useMuseum();
  const group = useRef<THREE.Group>(null);
  const motion = useRef<FigureMotion>({ phase: 0, speed: 0 });

  useFrame(({ camera }, rawDelta) => {
    const delta = Math.min(rawDelta, MAX_FRAME);
    const player = museum.player.current;
    const keys = museum.keys.current;
    const forward = held(keys, KEY_FORWARD) - held(keys, KEY_BACK);
    const right = held(keys, KEY_RIGHT) - held(keys, KEY_LEFT);
    const maxStep = SPEED * delta;

    let move = STILL;
    if (forward || right) {
      museum.target.current = null;
      move = { ...moveDirection(museum.yaw.current, forward, right), step: maxStep };
    } else if (museum.target.current) {
      move = followPath(player, museum.target.current.path, maxStep);
    }

    const { x, z } = player;
    const walk = stepWalker(player, motion.current, move, PLAYER_RADIUS, OBSTACLES, BOUNDS, delta);
    const target = museum.target.current;
    if (target && (target.path.length === 0 || walk.blocked)) museum.target.current = null;
    player.vx = (player.x - x) / delta;
    player.vz = (player.z - z) / delta;
    museum.roomNow.current = roomAt(ROOMS, player.x, player.z, museum.roomNow.current);

    if (group.current) {
      group.current.position.set(player.x, 0, player.z);
      group.current.rotation.y = player.heading;
      const { position } = camera;
      group.current.visible = Math.hypot(position.x - player.x, position.y - HEAD_HEIGHT, position.z - player.z) >= HIDE_WITHIN;
    }
  });

  return (
    <group ref={group}>
      <Figure look={STEVEN} motion={motion} />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
        <circleGeometry args={[0.45, 20]} />
        <meshBasicMaterial color="#000000" transparent opacity={0.14} depthWrite={false} />
      </mesh>
    </group>
  );
}

/** 1 when any of `names` is held, else 0. */
function held(keys: Set<string>, names: string[]) {
  return names.some((name) => keys.has(name)) ? 1 : 0;
}
