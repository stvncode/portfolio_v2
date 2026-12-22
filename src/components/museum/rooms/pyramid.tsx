"use client";

import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { DYNAMIC } from "@/components/town/kit/batched";
import { Box, type Vec3 } from "@/components/town/kit/shapes";
import { PYRAMID, ROOMS } from "../floor-plan";
import { bronze, gilt, MOODS } from "../materials";
import { CEILING_THICKNESS } from "./room-shell";

/** A glazing bar, placed in the plane of the glass. */
interface Bar {
  position: Vec3;
  rotation: Vec3;
  size: Vec3;
}

/** The pyramid stands on a low curb, so you see its base from below as a clean square. */
const CURB = 0.55;
const CURB_WALL = 0.3;
const BASE_Y = ROOMS.hall.height + CEILING_THICKNESS + CURB;
const HEIGHT = PYRAMID.apex - BASE_Y;
const HALF = PYRAMID.base / 2;
/** Diamonds along each edge of the base. */
const DIVISIONS = 7;
const HIP = 0.16;
const RING = 0.22;
const LATTICE = { thick: 0.07, wide: 0.05 };
const GLASS_GLOW = 1.05;
/** Bottom of the glass, toward the horizon, and the top, toward the open sky. */
const HORIZON = "#fff4e2";
const ZENITH = "#a9cdee";
const BARS = glazingBars();

/** The glass pyramid over the hall: a curb, a diamond lattice of bronze bars, and glowing sky-lit glass. */
export function Pyramid() {
  const ceiling = MOODS.hall.ceiling;
  const glass = useMemo(glassMaterial, []);
  const geometry = useMemo(glassGeometry, []);

  useEffect(
    () => () => {
      glass.map?.dispose();
      glass.dispose();
      geometry.dispose();
    },
    [glass, geometry],
  );

  const curbHeight = CURB + CEILING_THICKNESS;
  return (
    <group position={[PYRAMID.x, 0, PYRAMID.z]}>
      {[-1, 1].map((side) => (
        <group key={side}>
          <Box
            position={[side * (HALF + CURB_WALL / 2), ROOMS.hall.height + curbHeight / 2, 0]}
            size={[CURB_WALL, curbHeight, PYRAMID.base + CURB_WALL * 2]}
            color={ceiling}
          />
          <Box
            position={[0, ROOMS.hall.height + curbHeight / 2, side * (HALF + CURB_WALL / 2)]}
            size={[PYRAMID.base, curbHeight, CURB_WALL]}
            color={ceiling}
          />
          {/* A gilt frame round the opening, where the light comes in. */}
          <Box position={[side * (HALF + 0.06), ROOMS.hall.height - 0.05, 0]} size={[0.12, 0.1, PYRAMID.base + 0.24]} material={gilt} />
          <Box position={[0, ROOMS.hall.height - 0.05, side * (HALF + 0.06)]} size={[PYRAMID.base, 0.1, 0.12]} material={gilt} />
        </group>
      ))}
      <group position={[0, BASE_Y, 0]}>
        {BARS.map((bar, index) => (
          <Box key={index} position={bar.position} rotation={bar.rotation} size={bar.size} material={bronze} />
        ))}
        {/* The glass has a sky gradient: keep its UVs out of the batch. */}
        <group userData={DYNAMIC}>
          <mesh geometry={geometry} material={glass} />
        </group>
      </group>
    </group>
  );
}

/** The four triangles of glass, with v running from the base (0) to the tip (1). */
function glassGeometry(): THREE.BufferGeometry {
  const corners = baseCorners();
  const positions: number[] = [];
  const uvs: number[] = [];
  corners.forEach((corner, index) => {
    const next = corners[(index + 1) % corners.length];
    positions.push(corner.x, 0, corner.z, next.x, 0, next.z, 0, HEIGHT, 0);
    uvs.push(0, 0, 1, 0, 0.5, 1);
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  return geometry;
}

/** Glass lit from behind by the sky: warm near the base, clear blue toward the tip. */
function glassMaterial(): THREE.MeshBasicMaterial {
  const canvas = document.createElement("canvas");
  canvas.width = 2;
  canvas.height = 128;
  const context = canvas.getContext("2d");
  if (context) {
    const gradient = context.createLinearGradient(0, canvas.height, 0, 0);
    gradient.addColorStop(0, HORIZON);
    gradient.addColorStop(0.45, "#e6eff8");
    gradient.addColorStop(1, ZENITH);
    context.fillStyle = gradient;
    context.fillRect(0, 0, canvas.width, canvas.height);
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshBasicMaterial({
    map,
    color: new THREE.Color(1, 1, 1).multiplyScalar(GLASS_GLOW),
    side: THREE.DoubleSide,
    toneMapped: false,
    fog: false,
  });
}

/** Every bar of the pyramid: the base ring, the four hips and the diamond lattice between them. */
function glazingBars(): Bar[] {
  const apex = new THREE.Vector3(0, HEIGHT, 0);
  const corners = baseCorners().map((corner) => new THREE.Vector3(corner.x, 0, corner.z));
  const bars: Bar[] = [];
  corners.forEach((a, index) => {
    const b = corners[(index + 1) % corners.length];
    const outward = new THREE.Vector3().crossVectors(apex.clone().sub(a), b.clone().sub(a)).normalize();
    bars.push(bar(a, b, outward, RING, RING), bar(a, apex, outward, HIP, HIP));
    for (let step = 1; step < DIVISIONS; step += 1) {
      const share = step / DIVISIONS;
      const start = a.clone().lerp(b, share);
      // Parallel to each sloping edge, from the base to the opposite edge.
      bars.push(bar(start, b.clone().lerp(apex, 1 - share), outward, LATTICE.thick, LATTICE.wide));
      bars.push(bar(start, a.clone().lerp(apex, share), outward, LATTICE.thick, LATTICE.wide));
    }
  });
  return bars;
}

/** A bar from `from` to `to`, lying in the glass with its thickness along `outward`, just under the glass. */
function bar(from: THREE.Vector3, to: THREE.Vector3, outward: THREE.Vector3, thick: number, wide: number): Bar {
  const along = to.clone().sub(from);
  const length = along.length();
  along.normalize();
  const across = new THREE.Vector3().crossVectors(along, outward);
  const rotation = new THREE.Euler().setFromRotationMatrix(new THREE.Matrix4().makeBasis(along, outward, across));
  const middle = from.clone().add(to).multiplyScalar(0.5).addScaledVector(outward, -thick / 2);
  return {
    position: [middle.x, middle.y, middle.z],
    rotation: [rotation.x, rotation.y, rotation.z],
    size: [length, thick, wide],
  };
}

/** The base square's corners, going round. */
function baseCorners(): { x: number; z: number }[] {
  return [
    { x: -HALF, z: -HALF },
    { x: HALF, z: -HALF },
    { x: HALF, z: HALF },
    { x: -HALF, z: HALF },
  ];
}
