import * as THREE from "three";
import { type Material, MATERIALS } from "@/lib/museum/plan";
import { EXPOSURE_SCALE, MANIFEST } from "./manifest";
import { SUNLIT_GLSL } from "./sun";
import { TEXT_PREFIX } from "./text-cards";

/** The color, normal and roughness-metalness maps of one CC0 texture set. */
export interface Maps {
  color: THREE.Texture;
  normal: THREE.Texture;
  orm: THREE.Texture;
}

/** The box a room's reflection probe is projected onto, and where it was captured. */
export interface ProbeBox {
  min: THREE.Vector3;
  max: THREE.Vector3;
  center: THREE.Vector3;
}

/** What the planar mirror shares with every floor material. */
export interface MirrorUniforms {
  tMirror: THREE.IUniform<THREE.Texture>;
  /** World position to mirror texture coordinates. */
  mirrorMatrix: THREE.IUniform<THREE.Matrix4>;
  /** 1 while the mirror holds this frame's reflection, else 0 and floors use their probe. */
  mirrorOn: THREE.IUniform<number>;
}

/** 1 while the mirror draws: it takes alpha for how much it sees, so there the soft edges of leaves are solid. */
export const SOLID_LEAVES: THREE.IUniform<number> = { value: 0 };

/** Everything a room's materials need from the room: its lightmaps, its probe and the mirror. */
export interface RoomLook {
  lightmaps: THREE.Texture[];
  /** Each atlas's scale from the manifest. */
  scales: number[];
  envMap: THREE.Texture;
  box: ProbeBox;
  mirror: MirrorUniforms;
}

export interface PatchOptions {
  /** Light the diffuse from the lightmap as image-based light, without the probe's irradiance (the bake has the bounce). */
  baked?: boolean;
  box?: ProbeBox;
  /** How strongly the planar mirror shows in the material's upward faces at floor level, and how sharply. */
  mirror?: { uniforms: MirrorUniforms; strength: number; minRoughness: number };
  /** Diffuse light from these spherical-harmonics coefficients instead of the probe, plus the sun where it reaches. */
  sh?: THREE.Vector3[];
  /** How much of an `sh` material shows, 0 to 1: it dissolves in between. */
  fade?: { value: number };
  /** Cut-out leaves: both faces use the model's normals, and the darker its vertex colours, the less they shine. */
  leaves?: boolean;
  /** The plan material's tile shuffle and saturation, for room materials that have them. */
  surface?: Pick<Material, "tiles" | "saturation">;
}

/** Share of plain glass's reflection that museum glass keeps; the bake uses the same. */
const GLASS_REFLECTANCE = 0.3;
/** Prints get a little more light than the bake gives them, so the screenshots stay legible under AgX. */
const PRINT_LIFT = 1.15;
const PRINT_ROUGHNESS = 0.55;
const CARD_ROUGHNESS = 0.8;
/** A blank card until the screenshot loads. */
const PRINT_PLACEHOLDER = 0.6;
/** Plan materials the planar mirror shows in, and how strongly: polished stone most, parquet faintly. */
export const MIRROR_STRENGTH: Record<string, number> = { hall_floor: 0.75, marble: 1, wing_floor: 0.2 };
/** The least roughness a mirror floor keeps: polished stone reflects sharper than the default, waxed parquet softer. */
const MIRROR_MIN_ROUGHNESS: Record<string, number> = { hall_floor: 0.1, wing_floor: 0.3 };
/** The least roughness everything else keeps, so the probes and the half-size mirror resolve it without glitter. */
const MIN_ROUGHNESS = 0.2;
const CANVAS_PREFIX = "canvas:";
/** How much each floor tile's tone and polish differ from the next, as fractions either way. */
const TILE_TONE = 0.06;
const TILE_POLISH = 0.2;

/** The first texture loaded for each URL: rooms that share a set then share its GPU memory. */
const uploaded = new Map<string, THREE.Texture>();

/** Drops a share of the pixels, in a fine even grain (interleaved gradient noise). */
const DISSOLVE = "if ( fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ) >= museumFade ) discard;";
const IBL_IRRADIANCE = "iblIrradiance += getIBLIrradiance( geometryNormal );";
const LIGHTMAP_IRRADIANCE = "irradiance += lightMapIrradiance;";
const REFLECT_TO_WORLD = "reflectVec = inverseTransformDirection( reflectVec, viewMatrix );";
/** The directional light's block in three's lights_fragment_begin chunk: the only directional light is the sun. */
const SUN_BLOCK = /#if \( NUM_DIR_LIGHTS > 0 \) && defined\( RE_Direct \)[\s\S]*?#pragma unroll_loop_end\s*#endif/;
const DIRECT = "RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );";
/**
 * The sun on people and props: through the skylights only, and diffuse only. Its highlight turns the avatars' glossy
 * hair cards grey, and the probe already gives them their sheen.
 */
const SUN_DIFFUSE = `directLight.color *= museumSunlit( vMuseumWorld );
reflectedLight.directDiffuse += saturate( dot( geometryNormal, directLight.direction ) ) * directLight.color * BRDF_Lambert( material.diffuseColor );`;

/** Leaves whose normals point away from you would mirror the sky like glass at a flat angle. */
const LEAF_SHINE = `
float museumShade = min( vColor.g * 2.0, 1.0 );
material.specularColor *= museumShade;
material.specularF90 = 0.1 * museumShade;`;

/** The texture sets the named plan materials use. */
export function textureSetsOf(names: string[]): string[] {
  const sets = names.flatMap((name) => MATERIALS[name]?.texture ?? []);
  return sets.filter((set, index) => sets.indexOf(set) === index).sort();
}

/** Color, normal and roughness-metalness URLs of each set, in that order. */
export function textureUrls(sets: string[], small: boolean): string[] {
  return sets.flatMap((set) => {
    const files = MANIFEST.materials[set][small ? "small" : "src"];
    return [files.color, files.normal, files.orm];
  });
}

/** Loaded textures from `urls` (as `textureUrls` ordered them), set up to tile on glTF UVs. */
export function toMaps(sets: string[], urls: string[], textures: THREE.Texture[], anisotropy: number): Record<string, Maps> {
  return Object.fromEntries(
    sets.map((set, index) => {
      const [color, normal, orm] = [0, 1, 2].map((offset) => uploadOnce(urls[index * 3 + offset], textures[index * 3 + offset]));
      for (const texture of [color, normal, orm]) {
        // Another room may have set it up already: marking it again would upload it again.
        if (texture.wrapS === THREE.RepeatWrapping && texture.anisotropy === anisotropy) continue;
        texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
        texture.flipY = false;
        texture.anisotropy = anisotropy;
        texture.colorSpace = texture === color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        texture.needsUpdate = true;
      }
      return [set, { color, normal, orm }];
    }),
  );
}

/** A lightmap atlas as the bake wrote it: sRGB, on the second UV set, without mipmaps that would bleed across islands. */
export function prepareLightmap(texture: THREE.Texture) {
  texture.flipY = false;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.channel = 1;
  texture.generateMipmaps = false;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
}

/**
 * The material for a baked room mesh, from its plan material `name` and the atlas it is in.
 * Prints (`canvas:` materials) start as a blank card; give them a `map` once the screenshot loads.
 * Text cards (`text:` materials) are matte paper; give them their printed `map`, which may be clear around the text.
 */
export function roomMaterial(name: string, atlas: number | undefined, maps: Record<string, Maps>, look: RoomLook) {
  const baked = atlas !== undefined;
  const material = name.startsWith(CANVAS_PREFIX)
    ? printMaterial()
    : name.startsWith(TEXT_PREFIX)
      ? new THREE.MeshStandardMaterial({ roughness: CARD_ROUGHNESS, transparent: true, premultipliedAlpha: true })
      : planMaterial(name, maps);
  material.name = name;
  material.envMap = look.envMap;
  if (baked) {
    material.lightMap = look.lightmaps[atlas];
    material.lightMapIntensity = Math.PI * look.scales[atlas] * EXPOSURE_SCALE * (name.startsWith(CANVAS_PREFIX) ? PRINT_LIFT : 1);
  }
  const strength = MIRROR_STRENGTH[name];
  const mirror = strength
    ? { uniforms: look.mirror, strength, minRoughness: MIRROR_MIN_ROUGHNESS[name] ?? MIN_ROUGHNESS }
    : undefined;
  patchMaterial(material, { baked, box: look.box, mirror, surface: MATERIALS[name] });
  return material;
}

/**
 * Rewrites a standard material's lighting as `options` asks; materials with the same options share one program.
 * The scene's directional light is the sun: it lights `sh` materials where the skylights let it in, and nothing else,
 * since the bake already holds it. Baked materials lose it again where a person's shadow falls.
 */
export function patchMaterial(material: THREE.MeshStandardMaterial, options: PatchOptions) {
  const { baked = false, box, mirror, sh, fade = { value: 1 }, leaves = false, surface = {} } = options;
  material.onBeforeCompile = (shader) => {
    let maps = THREE.ShaderChunk.lights_fragment_maps;
    if (baked) maps = maps.replace(IBL_IRRADIANCE, "").replace(LIGHTMAP_IRRADIANCE, `${UNBLOCKED_SUN}\niblIrradiance += lightMapIrradiance;`);
    if (sh) maps = `${maps.replace(IBL_IRRADIANCE, "")}\niblIrradiance += shGetIrradianceAt( inverseTransformDirection( geometryNormal, viewMatrix ), localSH );`;
    const direct = THREE.ShaderChunk.lights_fragment_begin.replace(SUN_BLOCK, (block) =>
      sh ? block.replace(DIRECT, SUN_DIFFUSE) : baked ? PEOPLE_SHADOWS : "",
    );
    let fragment = shader.fragmentShader
      .replace(
        "#include <lights_physical_fragment>",
        `#include <lights_physical_fragment>\n${NORMAL_FILTERING.replace("MIN_ROUGHNESS", mirror ? "mirrorMinRoughness" : MIN_ROUGHNESS.toFixed(2))}`,
      )
      .replace("#include <lights_fragment_begin>", direct)
      .replace("#include <lights_fragment_maps>", maps);
    fragment = patchSurface(fragment, surface);
    let header = `varying vec3 vMuseumWorld;\n${SUNLIT_GLSL}\n`;
    shader.vertexShader = `varying vec3 vMuseumWorld;\n${shader.vertexShader.replace(
      "#include <worldpos_vertex>",
      `#include <worldpos_vertex>
vec4 museumLocal = vec4( transformed, 1.0 );
#ifdef USE_INSTANCING
  museumLocal = instanceMatrix * museumLocal;
#endif
vMuseumWorld = ( modelMatrix * museumLocal ).xyz;`,
    )}`;
    if (box) {
      Object.assign(shader.uniforms, {
        envBoxMin: { value: box.min },
        envBoxMax: { value: box.max },
        envProbePos: { value: box.center },
      });
      header += "uniform vec3 envBoxMin;\nuniform vec3 envBoxMax;\nuniform vec3 envProbePos;\n";
      fragment = fragment.replace(
        "#include <envmap_physical_pars_fragment>",
        THREE.ShaderChunk.envmap_physical_pars_fragment.replace(REFLECT_TO_WORLD, BOX_PROJECTION),
      );
    }
    if (mirror) {
      Object.assign(shader.uniforms, mirror.uniforms, {
        mirrorStrength: { value: mirror.strength },
        mirrorMinRoughness: { value: mirror.minRoughness },
      });
      header +=
        "uniform sampler2D tMirror;\nuniform mat4 mirrorMatrix;\nuniform float mirrorOn;\nuniform float mirrorStrength;\nuniform float mirrorMinRoughness;\n";
      fragment = fragment.replace("#include <lights_fragment_end>", `${PLANAR_REFLECTION}\n#include <lights_fragment_end>`);
    }
    if (sh) {
      Object.assign(shader.uniforms, { localSH: { value: sh }, museumFade: fade });
      header += "uniform vec3 localSH[ 9 ];\nuniform float museumFade;\n";
      fragment = fragment.replace("void main() {", `void main() {\n${DISSOLVE}`);
    }
    if (leaves) {
      shader.uniforms.solidLeaves = SOLID_LEAVES;
      header += "uniform float solidLeaves;\n";
      fragment = fragment
        .replace("#include <normal_fragment_begin>", THREE.ShaderChunk.normal_fragment_begin.replace("normal *= faceDirection;", ""))
        .replace("#include <lights_physical_fragment>", `#include <lights_physical_fragment>\n${LEAF_SHINE}`)
        .replace("#include <opaque_fragment>", "#include <opaque_fragment>\ngl_FragColor.a = max( gl_FragColor.a, solidLeaves );");
    }
    shader.fragmentShader = header + fragment;
  };
  const key = `museum|${baked}|${Boolean(box)}|${Boolean(mirror)}|${Boolean(sh)}|${leaves}|${surface.tiles ?? 0}|${surface.saturation ?? 1}`;
  material.customProgramCacheKey = () => key;
  material.needsUpdate = true;
}

/** A material from the plan's MATERIALS: tiling texture, flat colour, or glass. */
function planMaterial(name: string, maps: Record<string, Maps>): THREE.MeshStandardMaterial {
  const spec = MATERIALS[name];
  if (!spec) throw new Error(`Museum material "${name}" is not in the plan`);
  if (spec.glass) return glassMaterial();
  const set = spec.texture ? maps[spec.texture] : undefined;
  const material = new THREE.MeshStandardMaterial({
    color: new THREE.Color().setRGB(...(spec.color ?? spec.tint ?? [1, 1, 1]), THREE.LinearSRGBColorSpace),
    map: spec.color ? null : (set?.color ?? null),
    roughness: spec.roughness ?? spec.roughnessScale ?? 1,
    roughnessMap: set?.orm ?? null,
    metalness: spec.metallic ?? 0,
    metalnessMap: spec.metallic && set ? set.orm : null,
    // A glow is as bright as in the renders: the bake's exposure scales it like the lightmaps.
    emissive: new THREE.Color().setRGB(...(spec.emissive ?? [0, 0, 0]), THREE.LinearSRGBColorSpace),
    emissiveIntensity: (spec.emissiveStrength ?? 1) * EXPOSURE_SCALE,
  });
  if (set) {
    material.normalMap = set.normal;
    // glTF UVs run top-down, so tangent-space green flips, as GLTFLoader does for meshes without tangents.
    const strength = spec.normalStrength ?? 1;
    material.normalScale.set(strength, -strength);
  }
  return material;
}

/** Clear anti-reflective glass: only its Fresnel reflection, added over what is behind it. */
function glassMaterial() {
  return new THREE.MeshStandardMaterial({
    color: 0x000000,
    roughness: 0.03,
    metalness: 0,
    envMapIntensity: GLASS_REFLECTANCE,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
}

/** A matte print, blank until its screenshot arrives. */
function printMaterial() {
  return new THREE.MeshStandardMaterial({
    color: new THREE.Color().setScalar(PRINT_PLACEHOLDER),
    roughness: PRINT_ROUGHNESS,
  });
}

/** The fragment shader with the floor's tile shuffle and the texture's saturation, where the surface has them. */
function patchSurface(fragment: string, { tiles, saturation }: NonNullable<PatchOptions["surface"]>): string {
  let map = THREE.ShaderChunk.map_fragment;
  let roughness = THREE.ShaderChunk.roughnessmap_fragment;
  let normal = THREE.ShaderChunk.normal_fragment_maps;
  if (saturation !== undefined) {
    map = map.replace(
      "diffuseColor *= sampledDiffuseColor;",
      `float museumPeak = max( max( sampledDiffuseColor.r, sampledDiffuseColor.g ), sampledDiffuseColor.b );
sampledDiffuseColor.rgb = museumPeak - ( museumPeak - sampledDiffuseColor.rgb ) * ${saturation.toFixed(3)};
diffuseColor *= sampledDiffuseColor;`,
    );
  }
  if (tiles) {
    const grad = (sampler: string) => `textureGrad( ${sampler}, museumUv, museumDx, museumDy )`;
    map = `${map.replace("texture2D( map, vMapUv )", grad("map"))}\ndiffuseColor.rgb *= 1.0 + ( museumTile.z - 0.5 ) * ${(TILE_TONE * 2).toFixed(3)};`;
    roughness = `${roughness.replace("texture2D( roughnessMap, vRoughnessMapUv )", grad("roughnessMap"))}\nroughnessFactor *= 1.0 + ( museumTile.w - 0.5 ) * ${(TILE_POLISH * 2).toFixed(3)};`;
    normal = normal.replace("texture2D( normalMap, vNormalMapUv )", grad("normalMap"));
    fragment = fragment.replace("void main() {", `${TILE_HASH}\nvoid main() {\n${TILE_SHUFFLE.replace(/TILES/g, tiles.toFixed(1))}`);
  }
  return fragment
    .replace("#include <map_fragment>", map)
    .replace("#include <roughnessmap_fragment>", roughness)
    .replace("#include <normal_fragment_maps>", normal);
}

/** The texture already in use for `url`, or `texture` as the one from now on. */
function uploadOnce(url: string, texture: THREE.Texture) {
  if (!uploaded.has(url)) uploaded.set(url, texture);
  return uploaded.get(url)!;
}

/**
 * Filament's specular anti-aliasing: where the normal map turns faster than a pixel, the surface gets rougher.
 * The roughness also stays above MIN_ROUGHNESS, what the probes and the half-size mirror can resolve, so polished
 * floors reflect smoothly instead of glittering.
 */
const NORMAL_FILTERING = `
{
  vec3 du = dFdx( normal );
  vec3 dv = dFdy( normal );
  float alpha = material.roughness * material.roughness;
  float filtered = clamp( alpha * alpha + min( 0.3 * ( dot( du, du ) + dot( dv, dv ) ), 0.2 ), 0.0, 1.0 );
  material.roughness = max( sqrt( sqrt( filtered ) ), MIN_ROUGHNESS );
}`;

/** Four random numbers per floor tile. */
const TILE_HASH = `
vec4 museumHash( vec2 cell ) {
  return fract( sin( vec4( dot( cell, vec2( 127.1, 311.7 ) ), dot( cell, vec2( 269.5, 183.3 ) ), dot( cell, vec2( 419.2, 371.9 ) ),
    dot( cell, vec2( 113.5, 271.9 ) ) ) ) * 43758.5453 );
}`;

/**
 * Picks the texture tile each floor tile shows: a random one, moved by whole tiles with an even sum so the checker
 * keeps its colours. Lookups take the unshuffled UV's gradients, so the jumps at tile edges don't drop to a tiny mip.
 */
const TILE_SHUFFLE = `
vec4 museumTile = museumHash( floor( vMapUv * TILES ) );
vec2 museumShift = floor( museumTile.xy * TILES );
museumShift.y += mod( museumShift.x + museumShift.y, 2.0 );
vec2 museumUv = vMapUv + museumShift / TILES;
vec2 museumDx = dFdx( vMapUv );
vec2 museumDy = dFdy( vMapUv );`;

/** For baked materials, in place of the sun's direct light: how much of it a person's shadow blocks here. */
const PEOPLE_SHADOWS = `
float museumBlocked = 0.0;
#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
  float museumSun = museumSunlit( vMuseumWorld );
  if ( museumSun > 0.0 ) {
    DirectionalLightShadow museumShadow = directionalLightShadows[ 0 ];
    museumBlocked = museumSun * ( 1.0 - getShadow( directionalShadowMap[ 0 ], museumShadow.shadowMapSize,
      museumShadow.shadowIntensity, museumShadow.shadowBias, museumShadow.shadowRadius, vDirectionalShadowCoord[ 0 ] ) );
  }
#endif`;

/**
 * Takes the sun out of the bake's light where a person blocks it. Only where the bake has the sun: where the light is
 * well under the sun's, a glazing bar already shades it.
 */
const UNBLOCKED_SUN = `
#if NUM_DIR_LIGHTS > 0
{
  vec3 sunIn = directionalLights[ 0 ].color * saturate( dot( geometryNormal, directionalLights[ 0 ].direction ) );
  float bakedSun = smoothstep( 0.4, 0.8, dot( lightMapIrradiance, vec3( 1.0 ) ) / max( dot( sunIn, vec3( 1.0 ) ), 1e-4 ) );
  lightMapIrradiance = max( lightMapIrradiance - sunIn * museumBlocked * bakedSun, 0.0 );
}
#endif`;

/** Turns the reflection ray into a direction from the probe to where the ray leaves the room's box. */
const BOX_PROJECTION = `${REFLECT_TO_WORLD}
{
  // A doorway's floor lies just outside its room's box: project from the nearest point inside.
  vec3 from = clamp( vMuseumWorld, envBoxMin, envBoxMax );
  vec3 toFar = max( ( envBoxMax - from ) / reflectVec, ( envBoxMin - from ) / reflectVec );
  reflectVec = from + reflectVec * min( min( toFar.x, toFar.y ), toFar.z ) - envProbePos;
}`;

/**
 * Swaps the probe's reflection for the mirror's on upward faces at floor level. The mirror pass has no background,
 * so where it saw nothing (alpha 0) the probe stays. Poisson taps on a blurrier mip, stretched along the view,
 * look like the gloss streaks on polished stone.
 */
const PLANAR_REFLECTION = `
{
  float floorFace = step( 0.9, inverseTransformDirection( nonPerturbedNormal, viewMatrix ).y ) * step( abs( vMuseumWorld.y ), 0.05 );
  float mirrorMix = mirrorOn * mirrorStrength * floorFace;
  if ( mirrorMix > 0.0 ) {
    vec4 projected = mirrorMatrix * vec4( vMuseumWorld, 1.0 );
    vec2 mirrorUv = projected.xy / projected.w + normal.xz * 0.01;
    const vec2 TAPS[ 8 ] = vec2[](
      vec2( -0.613, 0.617 ), vec2( 0.170, -0.040 ), vec2( -0.299, 0.791 ), vec2( 0.645, 0.493 ),
      vec2( -0.651, 0.717 ), vec2( 0.421, 0.027 ), vec2( -0.817, -0.271 ), vec2( -0.705, -0.668 ) );
    float lod = clamp( material.roughness * 5.0, 0.0, 4.0 );
    vec2 spread = vec2( 0.25, 1.0 ) * material.roughness * material.roughness * 0.35;
    vec4 mirrored = textureLod( tMirror, mirrorUv, lod );
    for ( int i = 0; i < 8; i ++ ) mirrored += textureLod( tMirror, mirrorUv + TAPS[ i ] * spread, lod );
    mirrored /= 9.0;
    radiance = mix( radiance, mirrored.rgb / max( mirrored.a, 1e-3 ), smoothstep( 0.6, 1.0, mirrored.a ) * mirrorMix );
  }
}`;
