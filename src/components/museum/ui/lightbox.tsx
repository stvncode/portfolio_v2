"use client";

import { ChevronLeft, ChevronRight, X, ZoomIn, ZoomOut } from "lucide-react";
import Image from "next/image";
import { type MouseEvent, type PointerEvent, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ArtPart } from "@/data/museum-shots";
import { partName } from "@/lib/museum/exhibit-facts";
import { TAP_SLOP } from "../museum-context";

interface LightboxProps {
  /** What the screenshots are of. */
  title: string;
  parts: ArtPart[];
  /** The screenshot it opens with. */
  start: number;
  onClose: () => void;
}

const ROUND =
  "grid size-11 place-items-center rounded-full bg-white/10 text-white transition hover:bg-white/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white";

/** Screenshots at full resolution over everything else. While it is open the page behind it gets no keys. */
export function Lightbox({ title, parts, start, onClose }: LightboxProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const drag = useRef({ x: 0, y: 0, left: 0, top: 0, moved: false });
  const [index, setIndex] = useState(start);
  /** The spot to look at in real pixels, as shares of the screenshot; null while it fits the screen. */
  const [zoom, setZoom] = useState<{ x: number; y: number } | null>(null);
  const shot = parts[index];
  const many = parts.length > 1;

  const step = useCallback(
    (by: number) => {
      setIndex((current) => (current + by + parts.length) % parts.length);
      setZoom(null);
    },
    [parts],
  );

  useLayoutEffect(() => {
    const element = dialog.current;
    element?.showModal();
    stage.current?.focus();
    return () => element?.close();
  }, []);

  useEffect(() => {
    // On the way down, so the page's own key listeners never hear it.
    function handleKeyDown(event: KeyboardEvent) {
      event.stopPropagation();
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
      // Up close the arrows scroll.
      if (zoom) return;
      if (event.key === "ArrowLeft") step(-1);
      if (event.key === "ArrowRight") step(1);
    }
    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [onClose, step, zoom]);

  useLayoutEffect(() => {
    const element = stage.current;
    if (!element || !zoom) return;
    element.focus();
    element.scrollLeft = element.scrollWidth * zoom.x - element.clientWidth / 2;
    element.scrollTop = element.scrollHeight * zoom.y - element.clientHeight / 2;
  }, [zoom]);

  function handlePointerDown(event: PointerEvent<HTMLDivElement>) {
    const { scrollLeft, scrollTop } = event.currentTarget;
    drag.current = { x: event.clientX, y: event.clientY, left: scrollLeft, top: scrollTop, moved: false };
  }

  // Touch screens scroll by themselves.
  function handlePointerMove(event: PointerEvent<HTMLDivElement>) {
    if (event.pointerType !== "mouse" || event.buttons !== 1) return;
    const { x, y, left, top } = drag.current;
    if (Math.hypot(event.clientX - x, event.clientY - y) > TAP_SLOP) drag.current.moved = true;
    event.currentTarget.scrollLeft = left + x - event.clientX;
    event.currentTarget.scrollTop = top + y - event.clientY;
  }

  function handleImageClick(event: MouseEvent<HTMLImageElement>) {
    if (drag.current.moved) return;
    const { left, top, width, height } = event.currentTarget.getBoundingClientRect();
    setZoom(zoom ? null : { x: (event.clientX - left) / width, y: (event.clientY - top) / height });
  }

  return (
    <dialog
      ref={dialog}
      aria-label={`${title}, full size`}
      onCancel={onClose}
      className="m-0 h-dvh max-h-none w-screen max-w-none select-none overflow-hidden border-0 bg-neutral-950/95 p-0 text-white backdrop:bg-transparent animate-in fade-in motion-reduce:animate-none"
    >
      <div className="flex h-full flex-col">
        <div className="flex items-center gap-2 p-3 sm:p-4">
          <p aria-live="polite" className="min-w-0 flex-1 truncate pl-1 text-sm">
            <span className="font-medium">{title}</span>
            {many && (
              <span className="text-neutral-300 max-sm:block">
                <span className="max-sm:hidden"> · </span>
                {partName(shot)}, {index + 1} of {parts.length}
              </span>
            )}
          </p>
          <button
            type="button"
            onClick={() => setZoom(zoom ? null : { x: 0.5, y: 0.5 })}
            aria-label={zoom ? "Fit to the screen" : "Zoom to real size"}
            className={ROUND}
          >
            {zoom ? <ZoomOut className="size-5" aria-hidden /> : <ZoomIn className="size-5" aria-hidden />}
          </button>
          <button type="button" onClick={onClose} aria-label="Close" className={ROUND}>
            <X className="size-5" aria-hidden />
          </button>
        </div>
        <div
          ref={stage}
          tabIndex={-1}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          className={`flex min-h-0 flex-1 outline-none ${zoom ? "overflow-auto overscroll-contain" : "overflow-hidden px-3 pb-3 sm:px-20 sm:pb-6"}`}
        >
          <Image
            key={shot.src}
            src={shot.src}
            alt={many ? `${title}: ${partName(shot)}` : `A screenshot of ${title}`}
            width={shot.width}
            height={shot.height}
            unoptimized
            priority
            draggable={false}
            onClick={handleImageClick}
            className={zoom ? "m-auto max-w-none shrink-0 cursor-zoom-out" : "m-auto max-h-full w-auto min-w-0 max-w-full cursor-zoom-in rounded-lg object-contain"}
          />
        </div>
        {many && (
          <div className="flex justify-center gap-3 pb-4 sm:contents">
            <button type="button" onClick={() => step(-1)} aria-label="Previous screenshot" className={`${ROUND} sm:absolute sm:left-4 sm:top-1/2`}>
              <ChevronLeft className="size-6" aria-hidden />
            </button>
            <button type="button" onClick={() => step(1)} aria-label="Next screenshot" className={`${ROUND} sm:absolute sm:right-4 sm:top-1/2`}>
              <ChevronRight className="size-6" aria-hidden />
            </button>
          </div>
        )}
      </div>
    </dialog>
  );
}
