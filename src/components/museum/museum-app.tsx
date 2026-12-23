"use client";

import { useProgress } from "@react-three/drei";
import { Canvas } from "@react-three/fiber";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AgXToneMapping } from "three";
import { castMember } from "@/data/museum-cast";
import type { Interest } from "@/lib/museum/interest";
import { VIEWS } from "@/lib/museum/plan";
import { initialTier, TIERS } from "@/lib/museum/quality";
import type { RoomId } from "@/lib/museum/space";
import { type Conversation, converse, type TalkAction } from "@/lib/museum/talk";
import { type Focus, MuseumContext, type MuseumControls } from "./museum-context";
import { NEAR } from "./scene/camera-rig";
import { Scene } from "./scene/scene";
import { ExhibitPanel } from "./ui/exhibit-panel";
import { Hud } from "./ui/hud";
import { DisplayPanel, PortraitPanel } from "./ui/people-panels";
import { Prompt } from "./ui/prompt";
import { TalkPanel } from "./ui/talk-panel";
import { TourBar } from "./ui/tour-bar";
import { WelcomeCard } from "./ui/welcome-card";
import { useMuseumKeys } from "./use-museum-keys";
import { useMuted } from "./use-muted";
import { useTour } from "./use-tour";
import { useVisit } from "./use-visit";

const FAR = 140;
const GUIDE: Interest = { kind: "person", id: "jules" };
const ROOM_POLL_MS = 250;

export default function MuseumApp() {
  const [startTier] = useState(initialTier);
  const [tier, setTier] = useState(startTier);
  const [ready, setReady] = useState(false);
  const markReady = useCallback(() => setReady(true), []);
  // `?view=<id>` shows one of the plan's reference views, to set beside the bake's render of it.
  const [view] = useState(() => VIEWS.find((candidate) => candidate.id === new URLSearchParams(window.location.search).get("view")));

  const [entered, setEntered] = useState(false);
  const [part, setPart] = useState<number | null>(null);
  const [talk, setTalk] = useState<{ conversation: Conversation; number: number } | null>(null);
  const seen = useRef(new Set<string>());
  const met = useRef(new Map<string, number>());

  const visit = useVisit({ onOpen: handleOpen, onSetOff: () => guided.roam() });
  const { open, nearby, close, use, visitRoom, crowd, sound } = visit;
  const room = useRoom(visit.roomNow);
  const [muted, toggleMuted] = useMuted(sound);

  /** Remembers what you have looked at and whom you have met, and what they have to say this time. */
  function handleOpen(interest: Interest) {
    setPart(null);
    if (interest.kind === "exhibit") seen.current.add(interest.id);
    if (interest.kind !== "person") return;
    const before = met.current.get(interest.id) ?? 0;
    const { at, room } = crowd.actor(interest.id);
    const conversation = converse(castMember(interest.id), { at, room, seen: new Set(seen.current), met: before });
    setTalk((last) => ({ conversation, number: (last?.number ?? 0) + 1 }));
    met.current.set(interest.id, before + 1);
  }

  const { tour, stop, ...guided } = useTour(visit, open !== null);
  const shown = stop?.sight?.interest;
  useEffect(() => {
    if (shown?.kind === "exhibit") seen.current.add(shown.id);
  }, [shown]);
  const focus = useMemo<Focus | null>(() => {
    if (!entered) return { kind: "welcome" };
    if (!open) return stop && { kind: "tour", stop };
    return open.kind === "person" ? { kind: "talk", id: open.id } : { kind: "look", at: open, part };
  }, [entered, open, part, stop]);
  const controls = useMemo<MuseumControls>(() => ({ ...visit, focus }), [visit, focus]);

  function enter() {
    setEntered(true);
    sound.start();
  }

  function act(action: TalkAction) {
    close();
    if (action.type === "look") use(action.at);
    else if (action.type === "go") visitRoom(action.room);
    else guided.start(action.route);
  }

  useMuseumKeys(visit.keys, {
    onUse() {
      if (!entered || open?.kind === "person") return;
      if (open) close();
      else if (nearby) use(nearby);
    },
    onEscape: close,
    onWalk() {
      close();
      guided.roam();
    },
  });

  const listening = open?.kind === "person" || (tour !== null && tour.phase !== "walking" && tour.phase !== "waiting");
  useEffect(() => sound.hush(listening), [sound, listening]);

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
        {ready && !view && !entered && (
          <WelcomeCard
            onLookAround={enter}
            onTour={() => {
              enter();
              use(GUIDE);
            }}
          />
        )}
        {entered && (
          <>
            <Hud room={room} muted={muted} onMute={toggleMuted} onVisit={(to) => (typeof to === "string" ? visitRoom(to) : use(to))} />
            <Prompt interest={open || tour ? null : nearby} name={nearby?.kind === "person" ? castMember(nearby.id).name : undefined} onUse={() => nearby && use(nearby)} />
          </>
        )}
        {open?.kind === "exhibit" && <ExhibitPanel id={open.id} part={part} onPart={setPart} onOpen={use} onClose={close} />}
        {open?.kind === "portrait" && <PortraitPanel login={open.id} onOpen={use} onClose={close} />}
        {open?.kind === "display" && <DisplayPanel id={open.id} onClose={close} />}
        {open?.kind === "person" && talk && (
          <TalkPanel
            key={talk.number}
            who={castMember(open.id)}
            conversation={talk.conversation}
            onSay={(clip) => crowd.act(open.id, clip)}
            onAction={act}
            onClose={close}
          />
        )}
        {tour && !open && (
          <TourBar
            tour={tour}
            onEvent={guided.send}
            onLookCloser={() => {
              const at = tour.stops[tour.stop].sight?.interest;
              if (at) use(at);
            }}
            onCatchUp={guided.catchUp}
            onLeave={guided.leave}
          />
        )}
        <Cover ready={ready} />
      </div>
    </MuseumContext.Provider>
  );
}

/** The room you are in, for the page to show. */
function useRoom(roomNow: MuseumControls["roomNow"]): RoomId {
  const [room, setRoom] = useState(roomNow.current);
  useEffect(() => {
    const timer = window.setInterval(() => setRoom(roomNow.current), ROOM_POLL_MS);
    return () => window.clearInterval(timer);
  }, [roomNow]);
  return room;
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
