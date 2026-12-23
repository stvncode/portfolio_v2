import { ROOMS, SKYLIGHTS, SUN, TO_SUN, WELL_DEPTH } from "@/lib/museum/plan";
import { EXPOSURE_SCALE } from "./manifest";

/** The hall's light opening runs from under its coffers to the top of the pyramid's curb, as build_rooms.py builds it. */
const COFFER_DEPTH = 0.3;
const CURB = 0.7;
/** Half the sun's angular diameter in radians: a shadow edge softens by this much per metre from what casts it. */
const SUN_RADIUS = ((SUN.angle / 2) * Math.PI) / 180;

/** The sun's strength as three's directional light intensity, at the bake's exposure: the bake and it then agree. */
export const SUN_INTENSITY = SUN.strength * EXPOSURE_SCALE;

/**
 * GLSL for `float museumSunlit( vec3 world )`: how much of the sun's disc a world point sees through the skylights,
 * 0 to 1. Frosted ones pass no beam. The glazing bars aren't in it; only the openings are.
 */
export const SUNLIT_GLSL = `
const vec3 MUSEUM_TO_SUN = vec3( ${glsl(TO_SUN.x)}, ${glsl(TO_SUN.y)}, ${glsl(TO_SUN.z)} );
float museumThrough( vec3 p, vec4 rect, vec2 heights ) {
  vec2 low = p.xz + MUSEUM_TO_SUN.xz * ( ( heights.x - p.y ) / MUSEUM_TO_SUN.y );
  vec2 high = p.xz + MUSEUM_TO_SUN.xz * ( ( heights.y - p.y ) / MUSEUM_TO_SUN.y );
  vec4 inside = min( vec4( low, high ) - rect.xyxy, rect.zwzw - vec4( low, high ) );
  float soft = max( ( heights.x - p.y ) / MUSEUM_TO_SUN.y * ${glsl(SUN_RADIUS)}, 0.005 );
  return smoothstep( -soft, soft, min( min( inside.x, inside.y ), min( inside.z, inside.w ) ) );
}
float museumSunlit( vec3 p ) {
  float lit = 0.0;
${SKYLIGHTS.filter((skylight) => !skylight.frosted).map(opening).join("\n")}
  return lit;
}`;

/** One skylight's line in museumSunlit: its rect on the floor plan and the heights its opening runs between. */
function opening({ room, rect, kind }: (typeof SKYLIGHTS)[number]): string {
  const height = ROOMS[room].height;
  const [low, high] = kind === "pyramid" ? [height - COFFER_DEPTH, height - COFFER_DEPTH + CURB] : [height, height + WELL_DEPTH];
  const bounds = [rect.x - rect.w / 2, rect.z - rect.d / 2, rect.x + rect.w / 2, rect.z + rect.d / 2].map(glsl);
  return `  lit = max( lit, museumThrough( p, vec4( ${bounds.join(", ")} ), vec2( ${glsl(low)}, ${glsl(high)} ) ) );`;
}

/** A number as a GLSL float literal. */
function glsl(value: number): string {
  return value.toFixed(5);
}
