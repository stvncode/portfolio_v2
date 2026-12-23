"use client";

import { useProgress } from "@react-three/drei";
import { Canvas } from "@react-three/fiber";
import { useCallback, useMemo, useState } from "react";
import { AgXToneMapping } from "three";
import type { Interest } from "@/lib/museum/interest";
import { VIEWS } from "@/lib/museum/plan";
import { initialTier, TIERS } from "@/lib/museum/quality";
import { Hud } from "./hud";
import { type Focus, MuseumContext, type MuseumControls } from "./museum-context";
import { Scene } from "./scene/scene";
import { Panel } from "./ui/panel";
import { useMuseumKeys } from "./use-museum-keys";
import { useVisit } from "./use-visit";

const NEAR = 0.1;
const FAR = 140;

export default function MuseumApp() {
  const [startTier] = useState(initialTier);
  const [tier, setTier] = useState(startTier);
  const [ready, setReady] = useState(false);
  const markReady = useCallback(() => setReady(true), []);
  // `?view=<id>` shows one of the plan's reference views, to set beside the bake's render of it.
  const [view] = useState(() => VIEWS.find((candidate) => candidate.id === new URLSearchParams(window.location.search).get("view")));

  const [entered, setEntered] = useState(false);
  const [part, setPart] = useState<number | null>(null);
  const handleOpen = useCallback((_interest: Interest) => setPart(null), []);
  const visit = useVisit(handleOpen);
  const { open, nearby, close, use, sound } = visit;

  const focus = useMemo<Focus | null>(() => {
    if (!entered) return { kind: "welcome" };
    if (!open) return null;
    return open.kind === "person" ? { kind: "talk", id: open.id } : { kind: "look", at: open, part };
  }, [entered, open, part]);
  const controls = useMemo<MuseumControls>(() => ({ ...visit, focus }), [visit, focus]);

  function enter() {
    setEntered(true);
    sound.start();
  }

  useMuseumKeys(visit.keys, {
    onUse() {
      if (!entered) return;
      if (open) close();
      else if (nearby) use(nearby);
    },
    onEscape: close,
    onWalk: close,
  });

  return (
    <MuseumContext.Provider value={controls}>
      {/* The quality tier is on the page for devtools and performance scripts. */}
      <div className="fixed inset-0 select-none overflow-hidden bg-[#efe9df]" data-tier={tier}>
        <Canvas
          dpr={[1, TIERS[tier].dpr]}
          // With post-processing the composer resolves MSAA and tone-maps; without it the canvas and renderer do.
          gl={{ antialias: !TIERS[startTier].post, powerPreference: "high-performance" }}
          // The sun's shadows of the people, on tiers with post-processing.
          shadows={TIERS[startTier].post}
          onCreated={({ gl }) => {
            gl.toneMapping = AgXToneMapping;
            // Reading shader logs stalls the GPU, so only while developing.
            gl.debug.checkShaderErrors = process.env.NODE_ENV === "development";
          }}
          camera={{ near: NEAR, far: FAR }}
          style={{ touchAction: "none" }}
        >
          <MuseumContext.Provider value={controls}>
            <Scene tier={tier} startTier={startTier} setTier={setTier} ready={ready} onReady={markReady} view={view} />
          </MuseumContext.Provider>
        </Canvas>
        {ready && !view && <Hud />}
        {ready && !view && !entered && (
          <button type="button" onClick={enter} className="absolute inset-x-0 bottom-20 z-30 mx-auto w-40 rounded-full bg-black p-3 text-white">
            Look around
          </button>
        )}
        {entered && !open && nearby && (
          <button type="button" onClick={() => use(nearby)} className="absolute inset-x-0 bottom-20 z-30 mx-auto w-80 rounded-full bg-black p-3 text-white">
            E · {nearby.kind} {nearby.id}
          </button>
        )}
        {open && (
          <Panel label={open.id} onClose={close}>
            {open.kind} {open.id}
            <button type="button" onClick={() => setPart((part ?? -1) + 1)}>part</button>
          </Panel>
        )}
        <Cover ready={ready} />
      </div>
    </MuseumContext.Provider>
  );
}

/** A plain cover with a progress line, until the hall and its light are ready. */
function Cover({ ready }: { ready: boolean }) {
  const { progress } = useProgress();
  return (
    <div
      aria-hidden
      className={`pointer-events-none absolute inset-0 z-40 grid place-items-center bg-[#efe9df] transition-opacity duration-700 ${ready ? "opacity-0" : "opacity-100"}`}
    >
      <div className="flex w-48 flex-col items-center gap-3 text-neutral-600">
        <p className="text-sm font-medium">Opening the doors…</p>
        <div className="h-0.5 w-full overflow-hidden rounded-full bg-neutral-300">
          <div className="h-full bg-neutral-600 transition-[width] duration-300" style={{ width: `${progress}%` }} />
        </div>
      </div>
    </div>
  );
}
