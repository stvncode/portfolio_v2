import {
  audiblePiece,
  isNearRoom,
  MUSIC,
  type MusicPiece,
  musicLevel,
  murmurLevel,
  nextVariant,
  panOf,
  stepLevel,
  type Surface,
  surfaceAt,
} from "@/lib/museum/acoustics";
import { ROOMS } from "@/lib/museum/plan";
import { roomAt, type RoomId, type Vec3Like } from "@/lib/museum/space";
import type { Point } from "@/lib/town/pathfinding";
import { type Echo, impulseResponse } from "./reverb";
import SOUNDS from "./sounds.json";

/** Everything you hear in the museum. Silent until `start`. */
export interface Soundscape {
  /** Fades everything in. Browsers only allow it from a tap or a key press; calling it again does nothing. */
  start(): void;
  setMuted(muted: boolean): void;
  /** Puts your ears at a point, facing along `yaw` (0 faces +z), in `room`. Call it every frame. */
  listen(at: Vec3Like, yaw: number, room: RoomId): void;
  /** A footstep at a floor point. `weight` runs from 0, barely there, to 1, a jog. */
  footstep(at: Point, weight: number): void;
  /** Turns the music down while someone talks to you, and back up. */
  hush(on: boolean): void;
  /** Silence, and everything it holds let go. `start` begins again. */
  dispose(): void;
}

/** A sculpture's music on its way to the speakers. */
interface Voice {
  piece: MusicPiece;
  requested: boolean;
  muffle: BiquadFilterNode;
  level: GainNode;
  pan: StereoPannerNode;
}

/** The running audio graph. */
interface Rig {
  context: AudioContext;
  master: GainNode;
  /** What a conversation turns down: the music and the murmur. */
  background: GainNode;
  music: GainNode;
  murmur: GainNode;
  steps: GainNode;
  hallEcho: GainNode;
  wingEcho: GainNode;
  voices: Voice[];
  sheets: Partial<Record<Surface, AudioBuffer>>;
}

/** Gains that bring the files, all equally loud, to where they belong in the mix. */
const LEVEL = { music: 0.9, murmur: 0.15, steps: 0.5 };
/** How much of each goes into the room's echo. */
const ECHO = { background: 0.2, steps: 0.35 };
const HALL: Echo = { seconds: 2.8, delay: 0.025 };
const WING: Echo = { seconds: 0.9, delay: 0.008 };
const HUSHED = 1 / 3;
/** Low-pass cutoffs, in Hz, for music in your room and through a wall. */
const CLEAR = 18000;
const MUFFLED = 450;
/** Time constants of the fades, in seconds: each is about done after three. */
const FADE = { start: 0.5, mute: 0.05, hush: 0.13, move: 0.12, piece: 0.35, room: 0.4 };
/** Seconds between updates of the mix as you walk. */
const UPDATE = 0.1;
/** How much a footstep's pitch and level vary, either way. */
const VARY = { pitch: 0.06, level: 0.15 };
/** The level of the lightest step, as a share of the heaviest. */
const LIGHTEST = 0.1;

/** A soundscape for the museum. It loads its files after `start`. */
export function createSoundscape(): Soundscape {
  const ears = { x: 0, z: 0, yaw: 0, room: "hall" as RoomId };
  const lastStep: Record<Surface, number> = { stone: -1, wood: -1 };
  let downloads = new AbortController();
  let rig: Rig | null = null;
  let muted = false;
  let hushed = false;
  let playing: MusicPiece | null = null;
  let nextUpdate = 0;

  const followTab = () => {
    if (rig) void (document.hidden ? rig.context.suspend() : rig.context.resume());
  };

  return {
    start() {
      if (rig) return;
      downloads = new AbortController();
      playing = null;
      nextUpdate = 0;
      rig = createRig();
      rig.background.gain.value = hushed ? HUSHED : 1;
      glide(rig, rig.master.gain, muted ? 0 : 1, FADE.start);
      void rig.context.resume();
      document.addEventListener("visibilitychange", followTab);
      void loadSheet(rig, "stone", downloads.signal);
      void loadSheet(rig, "wood", downloads.signal);
      void playLoop(rig, "murmur", rig.murmur, downloads.signal);
    },

    setMuted(next) {
      muted = next;
      if (rig) glide(rig, rig.master.gain, muted ? 0 : 1, FADE.mute);
    },

    listen(at, yaw, room) {
      ears.x = at.x;
      ears.z = at.z;
      ears.yaw = yaw;
      ears.room = room;
      if (!rig || rig.context.currentTime < nextUpdate) return;
      nextUpdate = rig.context.currentTime + UPDATE;

      const inHall = room === "hall";
      glide(rig, rig.murmur.gain, LEVEL.murmur * murmurLevel(room), FADE.room);
      glide(rig, rig.hallEcho.gain, inHall ? 1 : 0, FADE.room);
      glide(rig, rig.wingEcho.gain, inHall ? 0 : 1, FADE.room);

      playing = audiblePiece(ears, yaw, room, playing);
      for (const voice of rig.voices) {
        const { piece } = voice;
        if (!voice.requested && isNearRoom(ears, piece)) {
          voice.requested = true;
          void playLoop(rig, piece.id, voice.muffle, downloads.signal);
        }
        glide(rig, voice.level.gain, piece === playing ? musicLevel(ears, room, piece) : 0, piece === playing ? FADE.move : FADE.piece);
        glide(rig, voice.pan.pan, panOf(ears, yaw, piece.stand), FADE.move);
        glide(rig, voice.muffle.frequency, room === piece.room ? CLEAR : MUFFLED, FADE.move);
      }
    },

    footstep(at, weight) {
      if (!rig || rig.context.state !== "running") return;
      const surface = surfaceAt(at, ears.room);
      const sheet = rig.sheets[surface];
      const level = stepLevel(ears, at, roomAt(ROOMS, at.x, at.z, ears.room) === ears.room);
      if (!sheet || level === 0) return;
      const variant = nextVariant(SOUNDS.steps[surface], lastStep[surface], Math.random());
      lastStep[surface] = variant;
      const { context } = rig;
      const source = new AudioBufferSourceNode(context, { buffer: sheet, playbackRate: around(VARY.pitch) });
      const gain = new GainNode(context, { gain: level * (LIGHTEST + (1 - LIGHTEST) * weight) * around(VARY.level) });
      const pan = new StereoPannerNode(context, { pan: panOf(ears, ears.yaw, at) });
      source.connect(gain).connect(pan).connect(rig.steps);
      source.start(0, variant * SOUNDS.stepSlot, SOUNDS.stepSlot);
    },

    hush(on) {
      hushed = on;
      if (rig) glide(rig, rig.background.gain, hushed ? HUSHED : 1, FADE.hush);
    },

    dispose() {
      downloads.abort();
      document.removeEventListener("visibilitychange", followTab);
      void rig?.context.close();
      rig = null;
    },
  };
}

/** Builds the graph, silent: sounds into their buses, the buses into the room's echo and a limiter, then the speakers. */
function createRig(): Rig {
  const context = new AudioContext();
  const silent = () => new GainNode(context, { gain: 0 });
  const master = silent();
  // The browser makes up for the compression, so the trim after it keeps the loudest peaks below full scale.
  const limiter = new DynamicsCompressorNode(context, { threshold: -6, knee: 0, ratio: 20, attack: 0.001, release: 0.15 });
  limiter.connect(new GainNode(context, { gain: 0.6 })).connect(master).connect(context.destination);

  const hallEcho = silent();
  const wingEcho = silent();
  const echo = new GainNode(context);
  echo.connect(new ConvolverNode(context, { buffer: impulseResponse(context, HALL) })).connect(hallEcho).connect(limiter);
  echo.connect(new ConvolverNode(context, { buffer: impulseResponse(context, WING) })).connect(wingEcho).connect(limiter);

  const background = new GainNode(context);
  const music = new GainNode(context, { gain: LEVEL.music });
  const murmur = silent();
  const steps = new GainNode(context, { gain: LEVEL.steps });
  background.connect(limiter);
  murmur.connect(background);
  music.connect(background);
  background.connect(new GainNode(context, { gain: ECHO.background })).connect(echo);
  steps.connect(limiter);
  steps.connect(new GainNode(context, { gain: ECHO.steps })).connect(echo);

  const voices = MUSIC.map((piece): Voice => {
    const muffle = new BiquadFilterNode(context, { type: "lowpass", frequency: MUFFLED, Q: 0 });
    const level = silent();
    const pan = new StereoPannerNode(context);
    muffle.connect(level).connect(pan).connect(music);
    return { piece, requested: false, muffle, level, pan };
  });
  return { context, master, background, music, murmur, steps, hallEcho, wingEcho, voices, sheets: {} };
}

/** Moves a parameter to `value`, about there after three times `seconds`. */
function glide(rig: Rig, param: AudioParam, value: number, seconds: number) {
  param.setTargetAtTime(value, rig.context.currentTime, seconds);
}

/** Loads a floor's footsteps. */
async function loadSheet(rig: Rig, surface: Surface, signal: AbortSignal) {
  rig.sheets[surface] = (await load(rig.context, `steps-${surface}`, signal)) ?? undefined;
}

/** Loads a loop and plays it into `target` for good. */
async function playLoop({ context }: Rig, name: string, target: AudioNode, signal: AbortSignal) {
  const buffer = await load(context, name, signal);
  if (!buffer) return;
  const loopEnd = SOUNDS.pad + SOUNDS.loops[name as keyof typeof SOUNDS.loops];
  const source = new AudioBufferSourceNode(context, { buffer, loop: true, loopStart: SOUNDS.pad, loopEnd });
  source.connect(target);
  source.start(0, SOUNDS.pad);
}

/** A decoded sound, or null when it couldn't be fetched: the museum is fine without it. */
async function load(context: AudioContext, name: string, signal: AbortSignal): Promise<AudioBuffer | null> {
  try {
    const response = await fetch(`/museum/sound/${name}.mp3`, { signal });
    if (!response.ok) return null;
    return await context.decodeAudioData(await response.arrayBuffer());
  } catch {
    return null;
  }
}

/** A random factor within `spread` of 1. */
function around(spread: number): number {
  return 1 + (Math.random() * 2 - 1) * spread;
}
