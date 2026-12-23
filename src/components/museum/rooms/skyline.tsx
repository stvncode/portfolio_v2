"use client";

import { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import contributors from "@/data/museum-contributors.json";
import { ROOMS, SKYLINE, skylineSpot } from "@/lib/museum/plan";
import { toWorld } from "@/lib/museum/space";

/** A bar's footprint along the plinth and across it, in metres. */
const BAR = { along: 0.044, across: 0.074 };
/** The busiest day's height, and what a day without pull requests still gets. */
const TALLEST = 0.7;
const SHORTEST = 0.006;
/** How much of the brass's texture a bar shows, so its scratches keep their size. */
const UV_SCALE = 0.15;

const DAYS = contributors.days;
const BUSIEST = Math.max(...DAYS);

/**
 * The year's merged pull requests as bars on their plinth, one per day: weeks along it, weekdays across it. `material` is
 * the room's brass.
 */
export function Skyline({ material }: { material: THREE.Material }) {
  const bars = useRef<THREE.InstancedMesh>(null);
  const geometry = useMemo(barGeometry, []);

  useLayoutEffect(() => {
    const plinth = { ...ROOMS.contributors, door: SKYLINE.rect };
    const matrix = new THREE.Matrix4();
    DAYS.forEach((count, day) => {
      const { along, across } = skylineSpot(day);
      const at = toWorld(plinth, along, across);
      // The square root keeps the quiet days visible beside the busiest.
      matrix.makeScale(1, SHORTEST + (TALLEST - SHORTEST) * Math.sqrt(count / BUSIEST), 1).setPosition(at.x, SKYLINE.height, at.z);
      bars.current!.setMatrixAt(day, matrix);
    });
    bars.current!.instanceMatrix.needsUpdate = true;
    bars.current!.computeBoundingSphere();
    return () => geometry.dispose();
  }, [geometry, material]);

  return <instancedMesh ref={bars} args={[geometry, material, DAYS.length]} />;
}

/** A one metre tall bar standing on its origin. The room runs along z. */
function barGeometry(): THREE.BufferGeometry {
  const geometry = new THREE.BoxGeometry(BAR.across, 1, BAR.along).translate(0, 0.5, 0);
  const uv = geometry.getAttribute("uv");
  for (let i = 0; i < uv.count; i += 1) uv.setXY(i, uv.getX(i) * UV_SCALE, uv.getY(i) * UV_SCALE);
  return geometry;
}
