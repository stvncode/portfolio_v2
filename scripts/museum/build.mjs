// Runs the museum asset pipeline: plan, fetch, tree, sounds, rooms, people, pack, credits.
// `npm run museum:build` runs every step; name steps to run only those, e.g. `node scripts/museum/build.mjs rooms pack`.
// `--rooms hall,2.8` bakes only those rooms, `--views hall-entrance` renders only those reference views.
// Blender is $BLENDER, or the default macOS install.
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const CACHE = join(ROOT, ".museum-cache");
const ROCKETBOX = join(CACHE, "rocketbox");
const BLENDER = process.env.BLENDER ?? "/Applications/Blender.app/Contents/MacOS/Blender";
const ASSETS = JSON.parse(readFileSync(new URL("./assets.json", import.meta.url), "utf8"));

const STEPS = {
  plan: () => run("npx", ["tsx", "scripts/museum/export-plan.ts"]),
  fetch: () => run("node", ["scripts/museum/fetch-assets.mjs"]),
  tree: () => blender("build_tree.py", ["--out", join(CACHE, "assets/models/christmas_tree")]),
  sounds: () => run("node", ["scripts/museum/sounds.mjs"]),
  rooms: buildRooms,
  people: buildPeople,
  pack: () => run("node", ["scripts/museum/pack.mjs"]),
  credits: () => run("node", ["scripts/museum/third-party.mjs"]),
};

const { values, positionals } = parseArgs({ allowPositionals: true, options: { rooms: { type: "string" }, views: { type: "string" } } });
const unknown = positionals.filter((step) => !(step in STEPS));
if (unknown.length) throw new Error(`Unknown step ${unknown.join(", ")}; the steps are ${Object.keys(STEPS).join(", ")}.`);
for (const step of positionals.length ? positionals : Object.keys(STEPS)) {
  console.log(`\n== museum ${step}`);
  STEPS[step]();
}

/** Builds every room of the current plan in one Blender scene and bakes those named by --rooms, or all of them. */
function buildRooms() {
  STEPS.plan();
  const plan = join(CACHE, "plan.json");
  const rooms = values.rooms ?? JSON.parse(readFileSync(plan, "utf8")).rooms.map((room) => room.id).join(",");
  const views = values.views ? ["--views", values.views] : [];
  blender("build_rooms.py", ["--plan", plan, "--assets", join(CACHE, "assets"), "--out", join(CACHE, "build/rooms"), "--rooms", rooms, ...views]);
}

/** Converts each avatar to GLB; each gender's rig avatar also exports that gender's clips. */
function buildPeople() {
  for (const avatar of ASSETS.rocketbox.avatars) {
    const fbx = join(ROCKETBOX, "Assets/Avatars", avatar.group, avatar.id, "Export", `${avatar.id}.fbx`);
    const args = ["--fbx", fbx, "--name", avatar.id, "--out", join(CACHE, "build/people")];
    if (avatar.rig) {
      args.push("--clips-out", `clips_${avatar.gender}.glb`);
      for (const clip of ASSETS.rocketbox.clips.filter((clip) => !clip.genders || clip.genders.includes(avatar.gender))) {
        const file = join(ROCKETBOX, "Assets/Animations", `all_animations_max_motextr_${clip.folder}`, `${avatar.gender}_${clip.file}.max.fbx`);
        args.push("--clip", `${clip.id}=${file}${clip.folder === "xy" ? "@xy" : ""}`);
      }
    }
    blender("build_avatar.py", args);
  }
}

/** Runs a script from scripts/museum/blender in background Blender. */
function blender(script, args) {
  run(BLENDER, ["-b", "--factory-startup", "--python-exit-code", "1", "-P", join(ROOT, "scripts/museum/blender", script), "--", ...args]);
}

/** Runs a command from the repo root and stops the pipeline if it fails. */
function run(command, args) {
  const { status, error } = spawnSync(command, args, { cwd: ROOT, stdio: "inherit" });
  if (error) throw error;
  if (status !== 0) process.exit(status ?? 1);
}
