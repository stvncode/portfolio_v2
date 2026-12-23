"use client";

import dynamic from "next/dynamic";
import { type ReactNode, useEffect, useState } from "react";

/** What is going on behind the cover. The last line stays while the cover fades. */
const WAITS = {
  doors: "Unlocking the doors…",
  paintings: "Hanging the paintings…",
  lights: "Turning on the lights…",
  open: "Turning on the lights…",
};
export type Stage = keyof typeof WAITS;

/** Three.js only runs in the browser, so the museum skips server rendering. */
const MuseumApp = dynamic(() => import("./museum-app"), { ssr: false });

/** Gets the museum ready behind `children`, which lift once you can walk in. */
export function MuseumLoader({ children }: { children: ReactNode }) {
  const [stage, setStage] = useState<Stage>("doors");
  /** Whether this browser can draw the museum. Null until it has been asked. */
  const [able, setAble] = useState<boolean | null>(null);
  const [lifted, setLifted] = useState(false);

  useEffect(() => setAble(canDraw()), []);

  return (
    <>
      {able && <MuseumApp stage={stage} onStage={setStage} />}
      {!lifted && (
        <div
          onTransitionEnd={(event) => event.target === event.currentTarget && setLifted(true)}
          className={`fixed inset-0 z-40 flex flex-col text-white transition-[opacity,visibility] duration-700 ${stage === "open" ? "invisible opacity-0" : ""}`}
        >
          <div className="relative min-h-0 flex-1">{children}</div>
          <div role="status" className="relative flex flex-col items-center gap-3 px-6 pb-8 text-center text-sm">
            {able === false ? <CannotOpen /> : <Waiting text={WAITS[stage]} />}
          </div>
        </div>
      )}
    </>
  );
}

function Waiting({ text }: { text: string }) {
  return (
    <>
      <span aria-hidden className="flex gap-1.5">
        {[0, 1, 2].map((dot) => (
          <span key={dot} className="size-2 animate-bounce rounded-full bg-white motion-reduce:animate-none" style={{ animationDelay: `${dot * 150}ms` }} />
        ))}
      </span>
      <p className="font-medium">{text}</p>
    </>
  );
}

/** What a browser gets that can't draw the museum. */
function CannotOpen() {
  return (
    <div className="max-w-md text-balance">
      <p className="font-semibold">The doors won&apos;t open in this browser.</p>
      <p className="mt-1 text-white/85">
        The museum is in 3D, and that takes WebGL 2. Come back with a newer browser or another device, and you&apos;re in.
      </p>
    </div>
  );
}

/** Whether there is WebGL 2, with colours brighter than the screen can show: the museum's light needs them. */
function canDraw(): boolean {
  const gl = document.createElement("canvas").getContext("webgl2");
  return Boolean(gl?.getExtension("EXT_color_buffer_float") ?? gl?.getExtension("EXT_color_buffer_half_float"));
}
