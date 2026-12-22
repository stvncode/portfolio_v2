"use client";

import { useEffect, useMemo } from "react";
import * as THREE from "three";
import type { Vec3 } from "@/components/town/kit/shapes";

/** One line of lettering. Sizes are in metres on the tablet. */
export interface TabletLine {
  text: string;
  /** Canvas font style and weight, for example `italic 500`. */
  style: string;
  size: number;
  color: string;
  /** Height of the line's middle above the tablet's middle. */
  y: number;
  /** Extra space between letters, as a share of the size. */
  tracking?: number;
}

interface TabletProps {
  lines: TabletLine[];
  width: number;
  height: number;
  background: string;
  position: Vec3;
}

const PIXELS_PER_METRE = 256;
/** Space kept clear at each side, as a share of the width. */
const MARGIN = 0.05;
/** A system serif, so no font is downloaded. */
const SERIF = "Georgia, 'Times New Roman', serif";

/** Lettering painted on a flat panel facing +z. Drawn on a canvas, so it needs no font download. */
export function Tablet({ lines, width, height, background, position }: TabletProps) {
  const texture = useMemo(() => paint(lines, width, height, background), [lines, width, height, background]);

  useEffect(() => () => texture.dispose(), [texture]);

  return (
    <mesh position={position}>
      <planeGeometry args={[width, height]} />
      <meshStandardMaterial map={texture} roughness={0.85} />
    </mesh>
  );
}

/** The tablet's face as a texture. */
function paint(lines: TabletLine[], width: number, height: number, background: string): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(width * PIXELS_PER_METRE);
  canvas.height = Math.round(height * PIXELS_PER_METRE);
  const context = canvas.getContext("2d");
  if (context) {
    context.fillStyle = background;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.textAlign = "center";
    context.textBaseline = "middle";
    for (const line of lines) {
      let size = line.size * PIXELS_PER_METRE;
      setFont(context, line, size);
      // Long lines shrink to fit inside the margins.
      const room = canvas.width * (1 - MARGIN * 2);
      const measured = context.measureText(line.text).width;
      if (measured > room) {
        size *= room / measured;
        setFont(context, line, size);
      }
      context.fillStyle = line.color;
      context.fillText(line.text, canvas.width / 2, canvas.height / 2 - line.y * PIXELS_PER_METRE);
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/** Sets a line's font and letter spacing at `size` pixels. */
function setFont(context: CanvasRenderingContext2D, line: TabletLine, size: number) {
  context.font = `${line.style} ${size}px ${SERIF}`;
  context.letterSpacing = `${(line.tracking ?? 0) * size}px`;
}
