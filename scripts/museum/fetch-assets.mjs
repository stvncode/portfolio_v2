// Downloads what scripts/museum/assets.json lists into .museum-cache/: CC0 textures, models and HDRIs from
// Poly Haven and ambientCG, and Rocketbox avatars and clips as single raw files from GitHub (never a clone).
// Files already in the cache are kept, so a rerun only fetches what is missing. After changing an asset's entry, delete
// its folder in the cache to fetch it again.
import { execFileSync } from "node:child_process";
import { createWriteStream, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const CACHE = join(ROOT, ".museum-cache");
const ASSETS = JSON.parse(readFileSync(new URL("./assets.json", import.meta.url), "utf8"));
const HEADERS = { "User-Agent": "museum-assets/1.0" };
const PARALLEL = 4;
const MB = 1024 * 1024;
const POLYHAVEN_MAPS = { Diffuse: "diff", Rough: "rough", nor_gl: "nor_gl" };
const AMBIENTCG_MAPS = { Color: "diff", Roughness: "rough", NormalGL: "nor_gl", Metalness: "metal" };
const ROCKETBOX_PARTS = ["body", "head", "opacity"];

const assets = [
  ...ASSETS.textures.map((texture) => (texture.source === "polyhaven" ? polyhavenTexture(texture) : ambientcgTexture(texture))),
  ...ASSETS.models.map(polyhavenModel),
  ...ASSETS.hdris.map(polyhavenHdri),
  rocketbox(ASSETS.rocketbox),
];
const jobs = await Promise.all(assets);
const downloads = jobs.flatMap((job) => job.files).filter((file) => !cached(file));
const bytes = await downloadAll(downloads);
for (const job of jobs) job.finish?.();

console.log(`Fetched ${downloads.length} files (${(bytes / MB).toFixed(1)} MB). Cache: ${(sizeOf(CACHE) / MB).toFixed(1)} MB in ${CACHE.slice(ROOT.length)}.`);

/** A Poly Haven texture set as {diff,rough,nor_gl}.jpg. */
async function polyhavenTexture(texture) {
  const dir = join(CACHE, "assets/textures", texture.id);
  if (existsSync(join(dir, "info.json"))) return { files: [] };
  const [files, info] = await Promise.all([api(`files/${texture.id}`), api(`info/${texture.id}`)]);
  return {
    files: Object.entries(POLYHAVEN_MAPS).map(([map, short]) => {
      const file = files[map][texture.res].jpg;
      return { url: file.url, path: join(dir, `${short}.jpg`), size: file.size };
    }),
    finish: () => writeInfo(dir, texture, info),
  };
}

/** An ambientCG texture set, unpacked from its zip into {diff,rough,nor_gl[,metal]}.jpg; displacement is dropped. */
async function ambientcgTexture(texture) {
  const dir = join(CACHE, "assets/textures", texture.id);
  if (existsSync(join(dir, "info.json"))) return { files: [] };
  const zip = join(dir, `${texture.id}.zip`);
  return {
    files: [{ url: `https://ambientcg.com/get?file=${texture.id}_${texture.res}-JPG.zip`, path: zip }],
    finish: () => {
      const unpacked = join(dir, "unzipped");
      rmSync(unpacked, { recursive: true, force: true });
      execFileSync("unzip", ["-q", "-o", "-j", zip, "-d", unpacked]);
      for (const name of readdirSync(unpacked)) {
        const map = Object.keys(AMBIENTCG_MAPS).find((key) => name.endsWith(`_${key}.jpg`));
        if (map) renameSync(join(unpacked, name), join(dir, `${AMBIENTCG_MAPS[map]}.jpg`));
      }
      rmSync(unpacked, { recursive: true });
      rmSync(zip);
      writeInfo(dir, texture, null);
    },
  };
}

/** A Poly Haven model as <id>.gltf with its buffers and textures beside it. */
async function polyhavenModel(model) {
  const dir = join(CACHE, "assets/models", model.id);
  if (existsSync(join(dir, "info.json"))) return { files: [] };
  const [files, info] = await Promise.all([api(`files/${model.id}`), api(`info/${model.id}`)]);
  const { gltf } = files.gltf[model.res];
  return {
    files: [
      { url: gltf.url, path: join(dir, `${model.id}.gltf`), size: gltf.size },
      ...Object.entries(gltf.include).map(([path, file]) => ({ url: file.url, path: join(dir, path), size: file.size })),
    ],
    finish: () => writeInfo(dir, model, info),
  };
}

/** A Poly Haven HDRI as <id>.hdr. */
async function polyhavenHdri(hdri) {
  const dir = join(CACHE, "assets/hdris", hdri.id);
  if (existsSync(join(dir, "info.json"))) return { files: [] };
  const [files, info] = await Promise.all([api(`files/${hdri.id}`), api(`info/${hdri.id}`)]);
  const file = files.hdri[hdri.res].hdr;
  return {
    files: [{ url: file.url, path: join(dir, `${hdri.id}.hdr`), size: file.size }],
    finish: () => writeInfo(dir, hdri, info),
  };
}

/** The Rocketbox licence, each avatar's FBX and textures, and every clip in each gender the cast needs. */
async function rocketbox(source) {
  const paths = ["LICENSE.md"];
  for (const avatar of source.avatars) {
    const folder = `Assets/Avatars/${avatar.group}/${avatar.id}`;
    paths.push(`${folder}/Export/${avatar.id}.fbx`);
    for (const part of avatar.parts ?? ROCKETBOX_PARTS) {
      const maps = part === "opacity" ? ["color"] : ["color", "normal", "specular"];
      paths.push(...maps.map((map) => `${folder}/Textures/${avatar.code}_${part}_${map}.tga`));
    }
  }
  for (const gender of new Set(source.avatars.map((avatar) => avatar.gender))) {
    for (const clip of source.clips.filter((clip) => !clip.genders || clip.genders.includes(gender))) {
      paths.push(`Assets/Animations/all_animations_max_motextr_${clip.folder}/${gender}_${clip.file}.max.fbx`);
    }
  }
  const dir = join(CACHE, "rocketbox");
  return {
    files: paths.map((path) => ({
      url: encodeURI(`https://raw.githubusercontent.com/${source.repo}/${source.commit}/${path}`),
      path: join(dir, path),
    })),
    finish: () =>
      writeFileSync(
        join(dir, "info.json"),
        JSON.stringify({ source: `https://github.com/${source.repo}/tree/${source.commit}`, license: source.license }, null, 1),
      ),
  };
}

/** Downloads the files a few at a time; returns the bytes fetched. */
async function downloadAll(files) {
  let bytes = 0;
  const queue = [...files];
  const worker = async () => {
    for (let file = queue.shift(); file; file = queue.shift()) {
      const size = await download(file);
      bytes += size;
    }
  };
  await Promise.all(Array.from({ length: PARALLEL }, worker));
  return bytes;
}

/** Streams one file to disk under a temporary name, so an interrupted download never looks complete. */
async function download({ url, path }) {
  const response = await fetch(url, { headers: HEADERS });
  if (!response.ok) throw new Error(`${response.status} ${response.statusText} for ${url}`);
  mkdirSync(dirname(path), { recursive: true });
  const partial = `${path}.part`;
  await pipeline(Readable.fromWeb(response.body), createWriteStream(partial));
  renameSync(partial, path);
  const { size } = statSync(path);
  console.log(`  ${path.slice(CACHE.length + 1)} (${(size / MB).toFixed(1)} MB)`);
  return size;
}

/** True when the file is already in the cache at its expected size. */
function cached({ path, size }) {
  return existsSync(path) && (size === undefined || statSync(path).size === size);
}

/** Records where an asset came from, its licence and authors, and its real-world size in metres. */
function writeInfo(dir, asset, info) {
  const dimensions = info?.dimensions?.map((millimetres) => millimetres / 1000) ?? null;
  const page = asset.source === "polyhaven" ? `https://polyhaven.com/a/${asset.id}` : `https://ambientcg.com/a/${asset.id}`;
  const record = { id: asset.id, source: page, license: asset.license, authors: info?.authors ?? asset.authors, sizeM: dimensions };
  writeFileSync(join(dir, "info.json"), JSON.stringify(record, null, 1));
}

/** A Poly Haven API response. */
async function api(path) {
  const response = await fetch(`https://api.polyhaven.com/${path}`, { headers: HEADERS });
  if (!response.ok) throw new Error(`${response.status} ${response.statusText} for Poly Haven ${path}`);
  return response.json();
}

/** Total bytes under a folder. */
function sizeOf(path) {
  if (!existsSync(path)) return 0;
  const stat = statSync(path);
  if (!stat.isDirectory()) return stat.size;
  return readdirSync(path).reduce((sum, name) => sum + sizeOf(join(path, name)), 0);
}
