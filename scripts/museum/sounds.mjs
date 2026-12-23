// Turns the recordings that scripts/museum/assets.json lists under `sounds` into public/museum/sound/: two sheets of
// footsteps, the crowd's murmur and a loop for each sculpture that plays music. Also writes sounds.json next to
// soundscape.ts, which tells the browser how long the loops are and where each footstep starts.
// Recordings already in .museum-cache/sounds/ are kept. Needs ffmpeg.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const CACHE = join(ROOT, ".museum-cache/sounds");
const OUT = join(ROOT, "public/museum/sound");
const MANIFEST = join(ROOT, "src/components/museum/sound/sounds.json");
const SOURCES = JSON.parse(readFileSync(new URL("./assets.json", import.meta.url), "utf8")).sounds;
const HEADERS = { "User-Agent": "museum-assets/1.0" };
const RATE = 44100;
/** Loudness of every loop. The soundscape's own levels start from here. */
const LUFS = -20;
/** Seconds a loop's file runs on past both ends, so an MP3 decoder's delay never shows at the seam. */
const PAD = 0.1;
/** Seconds each footstep gets on its sheet, and the silence that leads it in. */
const STEP = { slot: 0.5, lead: 0.01, length: 0.42, fade: 0.2, loudest: 0.25, peak: 0.7 };

/** When each footstep lands in its recording, in seconds. */
const STEPS = {
  stone: { source: "steps-stone", filter: "highpass=f=70,afftdn=nr=12:nf=-42", at: [7.77, 8.46, 22.3, 23.07, 23.8, 24.55, 25.27, 26.02] },
  // City shoes, then espadrilles.
  wood: { source: "steps-wood", filter: "highpass=f=50", at: [10.43, 11.26, 12.1, 17.36, 18.46, 19.64] },
};

/** Where each loop starts in its recording and how long it runs, in seconds; music is cut on a bar line. */
const LOOPS = {
  "smart-shuffle": { source: "jukebox", from: bars(130, 13, 0.224), length: bars(130, 24), filter: "lowpass=f=5000" },
  "sendspin-visualizer-hue-sync": { source: "lights", from: bars(120, 12, 0.023), length: bars(120, 24) },
  // A small speaker in a wooden box.
  "ai-radio-dj": { source: "radio", from: bars(85, 10, 0.342), length: bars(85, 16), filter: "highpass=f=280,highpass=f=280,lowpass=f=3200,lowpass=f=3200,acompressor=threshold=0.1:ratio=3" },
  // The first half of the Aria, up to where it repeats.
  "multichannel-players": { source: "pair", from: 1.72, length: 74.78 },
};

/** The two records of the smart fades piece, in bars at one tempo: each plays alone, then blends into the other. */
const MIX = { bpm: 85, alone: 4, blend: 4, records: [{ source: "record-a", bar: 4, offset: -0.003 }, { source: "record-b", bar: 8, offset: -0.002 }] };

/** Two stretches of the same crowd on top of each other, so no single voice can be followed. */
const MURMUR = { source: "murmur", from: [97, 131], length: 30, fade: 3, filter: "highpass=f=120,lowpass=f=2400,dynaudnorm=f=400:g=11:m=4" };

for (const source of SOURCES) await fetchSource(source);
mkdirSync(OUT, { recursive: true });
const manifest = { pad: PAD, stepSlot: STEP.slot, steps: {}, loops: {} };

for (const [surface, { source, filter, at }] of Object.entries(STEPS)) {
  const [recording] = decode(source, 1, filter);
  const sheet = new Float32Array(Math.round(at.length * STEP.slot * RATE));
  at.forEach((time, index) => sheet.set(cutStep(recording, time), Math.round(index * STEP.slot * RATE)));
  encode(`steps-${surface}`, [sheet], "96k");
  manifest.steps[surface] = at.length;
}

const crowd = decode(MURMUR.source, 2, MURMUR.filter);
writeLoop("murmur", crowd.map((channel) => mixDown(MURMUR.from.map((from) => loop(channel, from, MURMUR.length, MURMUR.fade)))), "64k");
for (const [id, { source, from, length, filter }] of Object.entries(LOOPS)) {
  writeLoop(id, decode(source, 1, filter).map((channel) => loop(channel, from, length, 0.015)), "64k");
}
writeLoop("smart-fades-beat-matching", [beatMatched()], "64k");

writeFileSync(MANIFEST, `${JSON.stringify(manifest, null, 2)}\n`);

/** Seconds that `count` bars of four take at a tempo, after an offset. */
function bars(bpm, count, offset = 0) {
  return offset + (count * 240) / bpm;
}

/** Downloads a recording into its own folder, unless it is there. */
async function fetchSource({ id, file }) {
  const target = recordingOf(id);
  if (existsSync(target)) return;
  const response = await fetch(file, { headers: HEADERS });
  if (!response.ok) throw new Error(`${response.status} ${response.statusText} for ${file}`);
  mkdirSync(join(CACHE, id), { recursive: true });
  writeFileSync(`${target}.part`, Buffer.from(await response.arrayBuffer()));
  renameSync(`${target}.part`, target);
}

/** Where a source's recording is kept. */
function recordingOf(id) {
  return join(CACHE, id, "recording.mp3");
}

/** A recording's samples, one array per channel, after an ffmpeg filter. */
function decode(id, channels, filter = "anull") {
  const { stdout } = ffmpeg(["-i", recordingOf(id), "-map", "0:a", "-af", filter, "-ac", String(channels), "-ar", String(RATE), "-f", "f32le", "pipe:1"]);
  const samples = new Float32Array(stdout.buffer, stdout.byteOffset, Math.floor(stdout.byteLength / 4));
  return Array.from({ length: channels }, (_, channel) => samples.filter((_, index) => index % channels === channel));
}

/** One footstep near `time`, from just before it lands, brought to the same level as the others. */
function cutStep(recording, time) {
  const around = recording.subarray(Math.max(0, Math.round((time - 0.1) * RATE)), Math.round((time + STEP.length + 0.1) * RATE));
  const window = Math.round(0.002 * RATE);
  const loudness = levels(around, window);
  const loudest = Math.max(...loudness.slice(0, Math.round(0.25 / 0.002)));
  const lands = loudness.findIndex((level) => level > loudest * 0.15) * window;
  const start = Math.max(0, lands - Math.round(STEP.lead * RATE));
  const step = around.slice(start, start + Math.round(STEP.length * RATE));
  const peak = step.reduce((most, sample) => Math.max(most, Math.abs(sample)), 0);
  const gain = Math.min(STEP.loudest / Math.max(...levels(step, Math.round(0.02 * RATE))), STEP.peak / peak);
  const ramp = STEP.lead * RATE;
  const fade = STEP.fade * RATE;
  return step.map((sample, index) => sample * gain * Math.min(1, index / ramp) * Math.min(1, (step.length - 1 - index) / fade) ** 2);
}

/** A stretch of a recording that repeats without a seam: its end blends into what came just before its start. */
function loop(channel, from, length, fade) {
  const start = Math.round(from * RATE);
  const count = Math.round(length * RATE);
  const blend = Math.round(fade * RATE);
  const out = channel.slice(start, start + count);
  for (let index = 0; index < blend; index += 1) {
    const turn = ((index + 1) / blend) * (Math.PI / 2);
    const at = count - blend + index;
    out[at] = out[at] * Math.cos(turn) + channel[start - blend + index] * Math.sin(turn);
  }
  return out;
}

/** The two records played in turn as one loop, each fading in over the other's last bars on the same beats. */
function beatMatched() {
  const bar = (240 / MIX.bpm) * RATE;
  const turn = (MIX.alone + MIX.blend) * bar;
  const out = new Float32Array(Math.round(turn * MIX.records.length));
  const blend = MIX.blend * bar;
  MIX.records.forEach(({ source, bar: first, offset }, index) => {
    const start = Math.round(first * bar + offset * RATE);
    const length = Math.round(turn + blend);
    const record = decode(source, 1)[0].subarray(start, start + length);
    const loudness = rms(record);
    for (let sample = 0; sample < length; sample += 1) {
      const level = Math.sin(Math.min(1, sample / blend, (length - sample) / blend) * (Math.PI / 2));
      out[(Math.round(index * turn) + sample) % out.length] += (record[sample] / loudness) * level * 0.1;
    }
  });
  return out;
}

/** Sounds of equal length on top of each other. */
function mixDown(layers) {
  return layers[0].map((_, index) => layers.reduce((sum, layer) => sum + layer[index], 0));
}

/** Encodes a loop with both ends run on by PAD, and notes its length. */
function writeLoop(id, channels, bitrate) {
  const pad = Math.round(PAD * RATE);
  const padded = channels.map((channel) => {
    const out = new Float32Array(channel.length + pad * 2);
    out.set(channel.subarray(channel.length - pad));
    out.set(channel, pad);
    out.set(channel.subarray(0, pad), pad + channel.length);
    return out;
  });
  encode(id, padded, bitrate, LUFS);
  manifest.loops[id] = channels[0].length / RATE;
}

/** Writes an MP3, brought to `lufs` when given. MP3 because every browser decodes it. */
function encode(name, channels, bitrate, lufs) {
  const samples = new Float32Array(channels[0].length * channels.length);
  channels.forEach((channel, offset) => channel.forEach((sample, index) => (samples[index * channels.length + offset] = sample)));
  const input = ["-f", "f32le", "-ar", String(RATE), "-ac", String(channels.length), "-i", "pipe:0"];
  let gain = 0;
  if (lufs !== undefined) {
    const { stderr } = ffmpeg([...input, "-af", "ebur128=framelog=quiet", "-f", "null", "-"], samples, "info");
    gain = lufs - Number(/Integrated loudness:\s+I:\s+(-?[\d.]+)/.exec(stderr.toString())[1]);
  }
  const target = join(OUT, `${name}.mp3`);
  ffmpeg([...input, "-af", `volume=${gain.toFixed(2)}dB`, "-c:a", "libmp3lame", "-b:a", bitrate, "-map_metadata", "-1", "-y", target], samples);
  console.log(`  ${name}.mp3 (${(channels[0].length / RATE).toFixed(1)} s, ${(statSync(target).size / 1024).toFixed(0)} KB)`);
}

/** Runs ffmpeg, optionally on samples, and stops if it fails. */
function ffmpeg(args, samples, loglevel = "error") {
  const input = samples && Buffer.from(samples.buffer, samples.byteOffset, samples.byteLength);
  const result = spawnSync("ffmpeg", ["-hide_banner", "-loglevel", loglevel, ...args], { input, maxBuffer: 2 ** 30 });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(result.stderr.toString());
  return result;
}

/** The root mean square of each window of samples in turn. */
function levels(samples, window) {
  return Array.from({ length: Math.floor(samples.length / window) }, (_, index) => rms(samples.subarray(index * window, (index + 1) * window)));
}

/** The root mean square of some samples. */
function rms(samples) {
  return Math.sqrt(samples.reduce((sum, sample) => sum + sample * sample, 0) / samples.length);
}
