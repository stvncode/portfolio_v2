// Compresses the Blender build in .museum-cache/build/ into what the site ships under public/museum/,
// and writes public/museum/bake-manifest.json. Run with `npm run museum:pack`.
//
// It reads, from build/rooms/: build.json ({ planHash, rooms: { <id>: { lightmaps: [{ file, scale }] } } }),
// <id>.glb, <id>-props.glb (rooms with scanned props only), the lightmap PNGs (8-bit sRGB, divided by `scale`)
// and sky.png. From build/people/: <avatar>.glb and <avatar>.json per avatar, and clips_<gender>.glb for each
// rig avatar in assets.json, whose JSON lists the clips with their speed_mps.
//
// The avatars' textures go through KTX-Software's `ktx`, in .museum-cache/tools/ktx/; run without it to see how to get it.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Material, NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS, KHRTextureBasisu } from "@gltf-transform/extensions";
import { dedup, listTextureSlots, meshopt, prune, resample, textureCompress } from "@gltf-transform/functions";
import { MeshoptDecoder, MeshoptEncoder } from "meshoptimizer";
import sharp from "sharp";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const CACHE = join(ROOT, ".museum-cache");
const ROOMS_IN = join(CACHE, "build/rooms");
const PEOPLE_IN = join(CACHE, "build/people");
const TEXTURES_IN = join(CACHE, "assets/textures");
const KTX = join(CACHE, "tools/ktx/bin/ktx");
const OUT = join(ROOT, "public/museum");
const URL_BASE = "/museum";
const ASSETS = JSON.parse(readFileSync(new URL("./assets.json", import.meta.url), "utf8"));
const PLAN = JSON.parse(readFileSync(join(CACHE, "plan.json"), "utf8"));

const PHONE = 1024;
/** Only colour ships above 1k: normal and roughness detail reads at a coarser scale, and the lightmap holds the occlusion. */
const MAP_SIZE = 1024;
const SKY_SIZE = [2048, 1024];
const LINEAR = ["--assign-tf", "linear", "--assign-primaries", "none"];
/** Pixels of an avatar's maps: colour of the head, the clothes and the hair cards, then normals and roughness. */
const AVATAR = { head: 1024, clothes: 1024, hair: 1024, normal: 512, rough: 256 };
const AVATAR_PHONE = { head: 512, clothes: 512, hair: 512, normal: 256, rough: 128 };
/**
 * How `ktx` encodes each kind of avatar map. Colour and roughness as ETC1S, which downloads small; clothes stand its
 * loss best. Normals as UASTC, since ETC1S leaves blotches in the shading. Its RDO runs on one thread, so the output
 * is the same from run to run.
 */
const KTX_ARGS = {
  head: ["--assign-tf", "srgb", ...etc1s(224)],
  clothes: ["--assign-tf", "srgb", ...etc1s(128)],
  hair: ["--assign-tf", "srgb", ...etc1s(192)],
  normal: [...LINEAR, "--encode", "uastc", "--uastc-quality", "2", "--uastc-rdo", "--uastc-rdo-l", "2", "--uastc-rdo-m", "--zstd", "19"],
  rough: [...LINEAR, ...etc1s(255)],
};
const PROP_TEXTURE = 1024;
/** Normal and roughness maps of the props, seen from a few metres away, keep less detail than colour. */
const DETAIL_SIZE = 512;
const DETAIL_SLOTS = /^(normal|metallicRoughness|occlusion)Texture$/;
const OTHER_SLOTS = /^(?!(normal|metallicRoughness|occlusion)Texture$)/;
const WEBP_QUALITY = 85;
const NORMAL_QUALITY = 90;
const LIGHTMAP_PHONE_QUALITY = 90;
/**
 * A desktop lightmap ships as lossy WebP at this quality when no island texel moves by more than LIGHTMAP_MAX_ERROR
 * (of 255), and lossless otherwise: crisp sun patches and glazing-bar shadows ring under lossy compression.
 */
const LIGHTMAP_QUALITY = 95;
const LIGHTMAP_MAX_ERROR = 12;
/** build_rooms.py's --pack-margin: texels this close to empty atlas space are padding, never sampled. */
const BAKE_MARGIN = 6;
/** Keyframe error the clips may lose: about a tenth of a degree at a joint, a millimetre at the root. */
const CLIP_TOLERANCE = 1e-3;
/** A bone that stays this close to its rest rotation (1 - |dot|, half a degree) in a whole clip needs no track. */
const REST_TOLERANCE = 1e-5;
/** Loops longer than this, in seconds, are cut to a seamless point shortly before it. */
const MAX_LOOP = 12;
/** Lightmap UVs need more than the default 12 bits to keep 2k atlas islands apart; one grid for the scene keeps seams shut. */
const GEOMETRY = { quantizePosition: 16, quantizeTexcoord: 16, quantizationVolume: "scene" };
/** Prune that keeps UV sets no material samples (lightmap UVs, and every UV once textures are stripped) and node extras. */
const KEEP = { keepAttributes: true, keepLeaves: true, keepExtras: true };

if (!existsSync(KTX)) {
  throw new Error(`Packing the people needs KTX-Software 4.4 at ${KTX}. Download its .pkg for this machine from
https://github.com/KhronosGroup/KTX-Software/releases, check its SHA-256 against the one listed there, and unpack it without installing:
  pkgutil --expand-full KTX-Software-*.pkg .museum-cache/tools/unpacked
  for part in tools library; do ditto .museum-cache/tools/unpacked/*-$part.pkg/Payload/usr/local .museum-cache/tools/ktx; done`);
}

await MeshoptEncoder.ready;
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ "meshopt.encoder": MeshoptEncoder, "meshopt.decoder": MeshoptDecoder });

const build = JSON.parse(readFileSync(join(ROOMS_IN, "build.json"), "utf8"));
for (const folder of ["rooms", "lightmaps", "materials", "people"]) {
  rmSync(join(OUT, folder), { recursive: true, force: true });
  mkdirSync(join(OUT, folder), { recursive: true });
}

const manifest = {
  planHash: build.planHash,
  rooms: await packRooms(),
  materials: await packMaterials(),
  sky: await packSky(),
  sun: { direction: threeAxes(PLAN.sun.direction), color: PLAN.sun.color },
  people: { avatars: await packAvatars(), clips: await packClips() },
};
writeFileSync(join(OUT, "bake-manifest.json"), `${JSON.stringify(manifest, null, 1)}\n`);
console.log(`Packed into public/museum: ${(sizeOf(OUT, ["shots"]) / 1024 / 1024).toFixed(1)} MB besides the shots.`);

/** Room geometry without textures, scanned props with small textures, and lightmaps for desktop and phones. */
async function packRooms() {
  const rooms = {};
  for (const [id, room] of Object.entries(build.rooms)) {
    const geometry = await io.read(join(ROOMS_IN, `${id}.glb`));
    for (const texture of geometry.getRoot().listTextures()) texture.dispose();
    await geometry.transform(prune(KEEP), meshopt({ encoder: MeshoptEncoder, ...GEOMETRY, cleanup: false }));
    await io.write(join(OUT, "rooms", `${id}.glb`), geometry);

    const propsPath = join(ROOMS_IN, `${id}-props.glb`);
    if (existsSync(propsPath)) {
      const props = await io.read(propsPath);
      await props.transform(...webpTextures(PROP_TEXTURE, WEBP_QUALITY, DETAIL_SIZE), meshopt({ encoder: MeshoptEncoder }));
      await io.write(join(OUT, "rooms", `${id}-props.glb`), props);
    }

    const lightmaps = [];
    for (const [index, lightmap] of room.lightmaps.entries()) {
      const name = `${id}_lm${index}`;
      const source = join(ROOMS_IN, lightmap.file);
      writeFileSync(join(OUT, "lightmaps", `${name}.webp`), await lightmapWebp(source));
      await sharp(source)
        .resize(PHONE, PHONE)
        .webp({ quality: LIGHTMAP_PHONE_QUALITY })
        .toFile(join(OUT, "lightmaps", `${name}@1k.webp`));
      lightmaps.push({ src: url(`lightmaps/${name}.webp`), srcSmall: url(`lightmaps/${name}@1k.webp`), scale: lightmap.scale });
    }

    rooms[id] = {
      glb: url(`rooms/${id}.glb`),
      props: existsSync(propsPath) ? url(`rooms/${id}-props.glb`) : null,
      lightmaps,
      probe: probeBox(id),
    };
  }
  return rooms;
}

/**
 * The shared tiling textures: colour, normal and occlusion-roughness-metalness. Maps over 1k get a 1k copy for phones;
 * the others serve phones as they are.
 */
async function packMaterials() {
  const materials = {};
  for (const texture of ASSETS.textures) {
    const dir = join(TEXTURES_IN, texture.id);
    const source = await sharp(join(dir, "diff.jpg")).metadata();
    const src = {};
    const small = {};
    for (const map of ["color", "normal", "orm"]) {
      const size = map === "color" ? texture.pack : Math.min(texture.pack, MAP_SIZE);
      src[map] = await packMap(dir, texture.id, map, fitted(source, size), "");
      small[map] = size > PHONE ? await packMap(dir, texture.id, map, fitted(source, PHONE), "@1k") : src[map];
    }
    materials[texture.id] = { src, small };
  }
  return materials;
}

/** The sky seen through the glass, as a tone-mapped equirectangular WebP. */
async function packSky() {
  await sharp(join(ROOMS_IN, "sky.png"))
    .resize(...SKY_SIZE, { fit: "fill" })
    .webp({ quality: WEBP_QUALITY })
    .toFile(join(OUT, "sky.webp"));
  return url("sky.webp");
}

/** Each avatar at 1024 for desktop and 512 for phones, its textures compressed for the GPU, with its measurements. */
async function packAvatars() {
  const avatars = {};
  for (const avatar of ASSETS.rocketbox.avatars) {
    const stats = JSON.parse(readFileSync(join(PEOPLE_IN, `${avatar.id}.json`), "utf8"));
    for (const [variant, sizes] of [["", AVATAR], ["@512", AVATAR_PHONE]]) {
      const document = await io.read(join(PEOPLE_IN, `${avatar.id}.glb`));
      await compressForGpu(document, sizes);
      await document.transform(meshopt({ encoder: MeshoptEncoder }));
      await io.write(join(OUT, "people", `${avatar.id}${variant}.glb`), document);
    }
    avatars[avatar.id] = {
      src: url(`people/${avatar.id}.glb`),
      srcSmall: url(`people/${avatar.id}@512.glb`),
      gender: avatar.gender,
      role: avatar.role,
      height: stats.height,
      legLength: stats.leg_length,
    };
  }
  return avatars;
}

/** Per gender, the shared clips split into a core file for the loading gate and a life file for later. */
async function packClips() {
  const clips = {};
  for (const rig of ASSETS.rocketbox.avatars.filter((avatar) => avatar.rig)) {
    const stats = JSON.parse(readFileSync(join(PEOPLE_IN, `${rig.id}.json`), "utf8"));
    const speeds = Object.fromEntries(stats.clips.map((clip) => [clip.name, clip.speed_mps]));
    const entry = { legLength: stats.leg_length, clips: {} };
    for (const set of ["core", "life"]) {
      const names = ASSETS.rocketbox.clips.filter((clip) => clip.set === set).map((clip) => clip.id);
      const document = await io.read(join(PEOPLE_IN, `clips_${rig.gender}.glb`));
      for (const animation of document.getRoot().listAnimations()) {
        if (!names.includes(animation.getName())) {
          for (const sampler of animation.listSamplers()) sampler.dispose();
          animation.dispose();
          continue;
        }
        keepSharedTracks(animation);
        trimLoop(document, animation, MAX_LOOP);
      }
      await document.transform(
        resample({ tolerance: CLIP_TOLERANCE }),
        prune({ keepLeaves: true }),
        dedup(),
        meshopt({ encoder: MeshoptEncoder }),
      );
      const file = `clips_${rig.gender}_${set}.glb`;
      await io.write(join(OUT, "people", file), document);
      entry[set] = url(`people/${file}`);
      for (const animation of document.getRoot().listAnimations()) {
        const name = animation.getName();
        entry.clips[name] = { duration: round(duration(animation)), speedMps: speeds[name] ?? null };
      }
    }
    clips[rig.gender] = entry;
  }
  return clips;
}

/**
 * Keeps only what carries over between Rocketbox avatars: bone rotations and the Bip01 root's translation.
 * Other translation and scale tracks would force the clip skeleton's proportions onto every avatar. Bones that never
 * leave their rest pose, mostly in the face, have no track either: the mixer holds them there.
 */
function keepSharedTracks(animation) {
  for (const channel of animation.listChannels()) {
    const path = channel.getTargetPath();
    const keep = (path === "rotation" && !atRest(channel)) || (path === "translation" && channel.getTargetNode()?.getName() === "Bip01");
    if (keep) continue;
    channel.getSampler()?.dispose();
    channel.dispose();
  }
}

/** Whether a rotation channel never leaves its bone's rest pose. */
function atRest(channel) {
  const rest = channel.getTargetNode().getRotation();
  const output = channel.getSampler().getOutput();
  return Array.from({ length: output.getCount() }, (_, key) => output.getElement(key, [])).every((rotation) => 1 - Math.abs(dot(rotation, rest)) < REST_TOLERANCE);
}

/** Cuts a loop longer than `seconds` at the frame in its last quarter whose pose comes closest to the first frame. */
function trimLoop(document, animation, seconds) {
  if (duration(animation) <= seconds) return;
  const rotations = animation.listChannels().filter((channel) => channel.getTargetPath() === "rotation");
  const times = rotations
    .map((channel) => channel.getSampler().getInput().getArray())
    .reduce((longest, keys) => (keys.length > longest.length ? keys : longest));
  let cut = seconds;
  let best = Infinity;
  for (const time of times.filter((time) => time >= seconds * 0.75 && time <= seconds)) {
    const error = rotations.reduce((sum, channel) => sum + 1 - Math.abs(dot(rotationAt(channel, 0), rotationAt(channel, time))), 0);
    if (error < best) [best, cut] = [error, time];
  }
  for (const sampler of animation.listSamplers()) {
    const input = sampler.getInput();
    const output = sampler.getOutput();
    const count = input.getArray().findIndex((time) => time > cut);
    if (count < 0) continue;
    const keys = (accessor, array) => document.createAccessor().setType(accessor.getType()).setArray(array).setBuffer(accessor.getBuffer());
    sampler.setInput(keys(input, input.getArray().slice(0, count)));
    sampler.setOutput(keys(output, output.getArray().slice(0, count * output.getElementSize())));
  }
}

/** The channel's quaternion at its last key at or before `time`. */
function rotationAt(channel, time) {
  const sampler = channel.getSampler();
  const times = sampler.getInput().getArray();
  const index = Math.max(0, times.findLastIndex((key) => key <= time));
  return sampler.getOutput().getElement(index, []);
}

/** Dot product of two quaternions. */
function dot(a, b) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
}

/** An animation's length in seconds. */
function duration(animation) {
  return Math.max(...animation.listSamplers().map((sampler) => sampler.getInput().getMax([])[0]));
}

/** The desktop lightmap: lossy where that stays true to the bake on every island texel, else lossless. */
async function lightmapWebp(source) {
  const { data, info } = await sharp(source).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const lossy = await sharp(source).webp({ quality: LIGHTMAP_QUALITY, effort: 6 }).toBuffer();
  const decoded = await sharp(lossy).removeAlpha().raw().toBuffer();
  const islands = islandTexels(data, info.width, info.height);
  let error = 0;
  for (let texel = 0; texel < islands.length; texel += 1) {
    if (!islands[texel]) continue;
    for (let channel = texel * 3; channel < texel * 3 + 3; channel += 1) error = Math.max(error, Math.abs(decoded[channel] - data[channel]));
  }
  const keepLossy = error <= LIGHTMAP_MAX_ERROR;
  console.log(`${basename(source)}: ${keepLossy ? "lossy" : "lossless"} (lossy would move an island texel by ${error})`);
  return keepLossy ? lossy : sharp(source).webp({ lossless: true, effort: 6 }).toBuffer();
}

/** Texels of an RGB atlas more than BAKE_MARGIN away from its empty (black) space. */
function islandTexels(rgb, width, height) {
  let inside = new Uint8Array(width * height).map((_, texel) => (rgb[texel * 3] + rgb[texel * 3 + 1] + rgb[texel * 3 + 2] > 0 ? 1 : 0));
  for (let step = 0; step < BAKE_MARGIN; step += 1) {
    const previous = inside;
    inside = previous.map((value, texel) => {
      const x = texel % width;
      const y = (texel - x) / width;
      const edge = x === 0 || y === 0 || x === width - 1 || y === height - 1;
      return value && !edge && previous[texel - 1] && previous[texel + 1] && previous[texel - width] && previous[texel + width] ? 1 : 0;
    });
  }
  return inside;
}

/** Writes one map of a texture set at `width` by `height` as WebP, and returns its URL. */
async function packMap(dir, id, map, { width, height }, suffix) {
  const resized = (file) => sharp(join(dir, file)).resize(width, height, { fit: "fill" });
  const image =
    map === "color"
      ? resized("diff.jpg").webp({ quality: WEBP_QUALITY })
      : map === "normal"
        ? resized("nor_gl.jpg").webp({ quality: NORMAL_QUALITY, smartSubsample: true })
        : (await orm(dir, resized, width, height)).webp({ quality: WEBP_QUALITY });
  const name = `${id}_${map}${suffix}.webp`;
  await image.toFile(join(OUT, "materials", name));
  return url(`materials/${name}`);
}

/** glTF textures as WebP within `size`, with normal, roughness and occlusion maps within `detail`. */
function webpTextures(size, quality, detail) {
  const compress = (max, slots) => textureCompress({ encoder: sharp, targetFormat: "webp", resize: [max, max], quality, slots });
  return [compress(detail, DETAIL_SLOTS), compress(size, OTHER_SLOTS)];
}

/** Turns the document's textures into KTX2, each kind of map within its size in `sizes`. */
async function compressForGpu(document, sizes) {
  document.createExtension(KHRTextureBasisu).setRequired(true);
  for (const texture of document.getRoot().listTextures()) {
    const kind = mapKind(texture);
    const image = sharp(texture.getImage()).resize(sizes[kind], sizes[kind], { fit: "inside" });
    const { hasAlpha } = await image.metadata();
    const format = `${hasAlpha ? "R8G8B8A8" : "R8G8B8"}_${KTX_ARGS[kind].includes("srgb") ? "SRGB" : "UNORM"}`;
    texture.setImage(ktx(["--format", format, "--generate-mipmap", ...KTX_ARGS[kind]], await image.png().toBuffer())).setMimeType("image/ktx2");
  }
}

/** Which of KTX_ARGS an avatar's texture is, from its slot and its material: Rocketbox names them body, head, hat and opacity. */
function mapKind(texture) {
  const [slot] = listTextureSlots(texture);
  if (slot === "normalTexture") return "normal";
  if (slot === "metallicRoughnessTexture") return "rough";
  const name = texture.listParents().find((parent) => parent instanceof Material).getName();
  return name.endsWith("_head") ? "head" : name.endsWith("_opacity") ? "hair" : "clothes";
}

/** `ktx` arguments for ETC1S at a quality from 1 to 255. */
function etc1s(quality) {
  return ["--encode", "basis-lz", "--clevel", "4", "--qlevel", String(quality)];
}

/** Runs `ktx create` on a PNG and returns the KTX2 file. */
function ktx(args, png) {
  const { status, stdout, stderr, error } = spawnSync(KTX, ["create", ...args, "--stdin", "--stdout"], { input: png, maxBuffer: 2 ** 26 });
  if (error) throw error;
  if (status !== 0) throw new Error(`ktx create ${args.join(" ")} failed: ${stderr}`);
  return stdout;
}

/** The occlusion-roughness-metalness map: no occlusion (the lightmap has it), roughness in green, metalness in blue. */
async function orm(dir, resized, width, height) {
  const channel = async (map) =>
    existsSync(join(dir, map)) ? (await resized(map).extractChannel(0).raw().toBuffer()) : null;
  const [rough, metal] = await Promise.all([channel("rough.jpg"), channel("metal.jpg")]);
  const pixels = Buffer.alloc(width * height * 3);
  for (let index = 0; index < width * height; index += 1) {
    pixels[index * 3] = 255;
    pixels[index * 3 + 1] = rough[index];
    pixels[index * 3 + 2] = metal ? metal[index] : 0;
  }
  return sharp(pixels, { raw: { width, height, channels: 3 } });
}

/** The room's box for its reflection probe, in three.js axes, from the plan's inner faces. */
function probeBox(id) {
  const room = PLAN.rooms.find((candidate) => candidate.id === id);
  return { min: [room.x[0], 0, -room.y[1]], max: [room.x[1], room.height, -room.y[0]] };
}

/** An image size scaled down to fit `size` on its longer side. */
function fitted({ width, height }, size) {
  const scale = Math.min(1, size / Math.max(width, height));
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

/** A Blender-axes vector in three.js axes. */
function threeAxes([x, y, z]) {
  return [x, z, -y];
}

/** The public URL of a file under public/museum. */
function url(path) {
  return `${URL_BASE}/${path}`;
}

/** Rounded to milliseconds. */
function round(value) {
  return Math.round(value * 1000) / 1000;
}

/** Total bytes under a folder, leaving out the named subfolders. */
function sizeOf(path, skip = []) {
  const stat = statSync(path);
  if (!stat.isDirectory()) return stat.size;
  return readdirSync(path)
    .filter((name) => !skip.includes(name))
    .reduce((sum, name) => sum + sizeOf(join(path, name)), 0);
}
