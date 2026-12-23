// Writes the floor plan to .museum-cache/plan.json for the Blender build. Run with `node scripts/museum/build.mjs plan`.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { bakePlan, planHash } from "@/lib/museum/bake-plan";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const OUTPUT = join(ROOT, ".museum-cache/plan.json");

const plan = bakePlan();
const hash = planHash(plan);
mkdirSync(dirname(OUTPUT), { recursive: true });
writeFileSync(OUTPUT, `${JSON.stringify({ ...plan, hash }, null, 1)}\n`);

const exhibits = plan.rooms.reduce((sum, room) => sum + room.exhibits.length, 0);
console.log(`Wrote ${OUTPUT.slice(ROOT.length)}: ${plan.rooms.length} rooms, ${exhibits} framed prints, hash ${hash}.`);
