"""Renders sculptures in a neutral gallery corner on the CPU, so a piece can be checked without a bake (the GPU stays
free for the bake and perf measurements):

  Blender -b --factory-startup -P scripts/museum/blender/sculptures/preview.py -- \\
      --plan .museum-cache/plan.json --assets .museum-cache/assets --out <dir> --piece <id|all>

Writes <dir>/<id>_front.png and <dir>/<id>_three_quarter.png, and prints each piece's triangles and bounds. A piece
stands where plan.json puts it when the plan lists it, else on a sample stand: the 2.8 dais for a centrepiece, a wall
plinth for the rest.
"""
import argparse
import json
import math
import os
import sys

import bpy
import numpy as np
from mathutils import Vector

BLENDER_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SAMPLES = {
    "centerpiece": {"center": [0, 0], "size": [4.4, 4.4], "heading": 0, "base": 0.3, "maxHeight": 3},
    "wall": {"center": [0, 0], "size": [2.4, 0.8], "heading": 0, "base": 0.9, "maxHeight": 2.4},
}
# (azimuth from the piece's front, elevation) in degrees.
VIEWS = {"front": (0, 8), "three_quarter": (-38, 20)}
FOV = 30
EXPOSURE = 0.0
TRIANGLE_BUDGET = 40000


def main():
    args = _parse_args()
    br, sculptures = _load_builders(args)
    plan = json.load(open(args.plan))
    placed = {s["id"]: s for room in plan["rooms"] for s in room.get("sculptures") or []}
    pieces = sorted(sculptures.REGISTRY) if args.piece == "all" else [args.piece]
    unknown = [p for p in pieces if p not in sculptures.REGISTRY]
    if unknown:
        raise SystemExit(f"no piece module builds {', '.join(unknown)}")
    os.makedirs(args.out, exist_ok=True)
    for exhibit in pieces:
        _preview(br, sculptures, plan, placed.get(exhibit) or _sample(br, exhibit), args)


def _preview(br, sculptures, plan, spec, args):
    """Builds one piece on its stand in a fresh scene and renders both views."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mats = {name: sculptures.make_material(name, m, args.assets, br) for name, m in plan["materials"].items()}
    scene = br.Scene(mats)
    sculptures.build_all(scene, mats, [spec], br, args.assets)
    kit = sculptures.Kit(scene, mats, spec, br, args.assets)
    _corner(scene, kit, mats, br)
    scene.finish()
    _lights(plan, args.assets, kit, br)
    objs = [o for o in bpy.data.objects if o.get("exhibit") == spec["id"]]
    lo, hi = _report(spec, kit, objs)
    _setup_render(args.samples)
    for view, (azimuth, elevation) in VIEWS.items():
        _camera(kit, lo, hi, azimuth, elevation)
        bpy.context.scene.render.filepath = os.path.join(args.out, f"{spec['id']}_{view}.png")
        bpy.ops.render.render(write_still=True)
        print(f"preview {spec['id']} {view}: {bpy.context.scene.render.filepath}")


def _corner(scene, kit, mats, br):
    """Floor, a wall behind the piece and the dais or plinth it stands on, from the spec's free top."""
    spec = kit.spec
    room = scene.part("preview", "corner")
    floor = scene.part("preview", "floor")
    plinth = spec["base"] > 0.5
    back = kit.depth / 2 + (0.05 if plinth else 2.5)
    floor.face([kit.place(x, y, -spec["base"]) for x, y in ((-30, -30), (30, -30), (30, 30), (-30, 30))],
               mats["wing_floor"], normal=(0, 0, 1))
    room.face([kit.place(x, back, z - spec["base"]) for x, z in ((-30, 0), (30, 0), (30, 6), (-30, 6))], mats["trim"],
              normal=kit.turn(0, -1, 0))
    (cx, cy), (w, d) = spec["center"], spec["size"]
    if abs(math.sin(kit.heading)) > 0.5:  # size runs along the piece's axes, the stand along the world's
        w, d = d, w
    if plinth:
        br._plinth(room, {"pos": (cx, cy), "size": (w, d, spec["base"])}, mats["marble"])
    else:
        br._bevel_box(room, Vector, (cx - w / 2, cy - d / 2, 0.0), (cx + w / 2, cy + d / 2, spec["base"]),
                      mats["marble"], 0.02, 3)


def _lights(plan, assets, kit, br):
    """The plan's sky without its sun disc, its sun, and a soft area light over the piece's front."""
    sky = br._sky_pixels(plan, assets)
    h, w, _ = sky.shape
    img = bpy.data.images.new("sky", w, h, float_buffer=True, alpha=False)
    img.colorspace_settings.name = "Linear Rec.709"
    img.pixels.foreach_set(np.dstack([sky, np.ones((h, w), np.float32)]).ravel())
    world = bpy.data.worlds.new("sky")
    bpy.context.scene.world = world
    nt = world.node_tree
    env = nt.nodes.new("ShaderNodeTexEnvironment")
    env.image = img
    nt.nodes["Background"].inputs["Strength"].default_value = plan["sky"]["strength"]
    nt.links.new(env.outputs["Color"], nt.nodes["Background"].inputs["Color"])

    sun = plan["sun"]
    ld = bpy.data.lights.new("sun", "SUN")
    ld.energy, ld.angle, ld.color = sun["strength"], math.radians(sun["angle"]), sun["color"]
    ob = bpy.data.objects.new("sun", ld)
    ob.rotation_euler = Vector(sun["direction"]).to_track_quat("Z", "Y").to_euler()
    bpy.context.scene.collection.objects.link(ob)

    ld = bpy.data.lights.new("soft", "AREA")
    ld.shape, ld.size, ld.energy = "DISK", 3.0, 600
    ob = bpy.data.objects.new("soft", ld)
    ob.location = kit.place(0, -2.5, 4.0)
    ob.rotation_euler = (kit.place(0, 0, 0.5) - ob.location).to_track_quat("-Z", "Y").to_euler()
    ob.visible_camera = False
    bpy.context.scene.collection.objects.link(ob)


def _report(spec, kit, objs):
    """Prints the piece's triangles and piece-local bounds against its budget and free top; returns the world bounds."""
    meshes = [o for o in objs if o.type == "MESH"]
    tris = sum(len(p.vertices) - 2 for o in meshes for p in o.data.polygons)
    world = [o.matrix_world @ v.co for o in meshes for v in o.data.vertices]
    c, s = math.cos(-kit.heading), math.sin(-kit.heading)
    local = [((p.x - kit.origin.x) * c - (p.y - kit.origin.y) * s, (p.x - kit.origin.x) * s + (p.y - kit.origin.y) * c,
              p.z - kit.origin.z) for p in world]
    lo, hi = [min(p[i] for p in local) for i in range(3)], [max(p[i] for p in local) for i in range(3)]
    print(f"preview {spec['id']}: {tris} triangles in {len(meshes)} meshes; x {lo[0]:.2f}..{hi[0]:.2f}, "
          f"y {lo[1]:.2f}..{hi[1]:.2f}, z {lo[2]:.2f}..{hi[2]:.2f}; free top {kit.width} x {kit.depth}, "
          f"up to {kit.max_height}")
    if tris > TRIANGLE_BUDGET:
        print(f"WARNING {spec['id']}: {tris} triangles is over the {TRIANGLE_BUDGET} budget")
    if (min(lo[0], -hi[0]) < -kit.width / 2 - 0.01 or min(lo[1], -hi[1]) < -kit.depth / 2 - 0.01
            or lo[2] < -0.01 or hi[2] > kit.max_height + 0.01):
        print(f"WARNING {spec['id']}: the piece leaves its free top or rises over maxHeight")
    return [min(p[i] for p in world) for i in range(3)], [max(p[i] for p in world) for i in range(3)]


def _camera(kit, lo, hi, azimuth, elevation):
    """A camera `azimuth` round from the front and `elevation` up, back just far enough to frame the bounds."""
    lo = Vector((lo[0], lo[1], min(lo[2], kit.origin.z - 0.25)))
    hi = Vector(hi)
    target = (lo + hi) / 2
    az, el = math.radians(azimuth), math.radians(elevation)
    back = kit.turn(math.sin(az) * math.cos(el), -math.cos(az) * math.cos(el), math.sin(el))
    right = back.cross(Vector((0, 0, 1))).normalized()
    up = right.cross(back)
    tan_y = math.tan(math.radians(FOV / 2))
    tan_x = tan_y * 960 / 600
    corners = [Vector((x, y, z)) - target for x in (lo.x, hi.x) for y in (lo.y, hi.y) for z in (lo.z, hi.z)]
    reach = max(c.dot(back) + max(abs(c.dot(right)) / tan_x, abs(c.dot(up)) / tan_y) for c in corners)
    cd = bpy.data.cameras.new("preview")
    cd.sensor_fit = "VERTICAL"
    cd.angle_y = math.radians(FOV)
    cd.clip_start, cd.clip_end = 0.02, 100
    cam = bpy.data.objects.new("preview", cd)
    cam.location = target + back * reach * 1.08
    cam.rotation_euler = (target - cam.location).to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.collection.objects.link(cam)
    bpy.context.scene.camera = cam


def _setup_render(samples):
    """Cycles on the CPU, a few cores spare, OIDN-denoised at 960 x 600 through AgX."""
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    sc.cycles.device = "CPU"
    sc.cycles.samples = samples
    sc.cycles.use_denoising = True
    sc.cycles.denoiser = "OPENIMAGEDENOISE"
    sc.render.threads_mode = "FIXED"
    sc.render.threads = max(1, os.cpu_count() - 4)
    sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = 960, 600, 100
    sc.view_settings.view_transform = "AgX"
    sc.view_settings.exposure = EXPOSURE
    s = sc.render.image_settings
    s.file_format, s.color_depth = "PNG", "8"


def _sample(br, exhibit):
    """A stand for a piece the plan doesn't place yet: the dais for a centrepiece, a wall plinth for the rest."""
    curation = json.load(open(os.path.join(br.ROOT, "src/data/museum-curation.json")))
    forms = {e["id"]: e["form"] for wing in curation["curated"]["wings"] for e in wing["exhibits"]}
    kind = "centerpiece" if forms.get(exhibit, "centerpiece") == "centerpiece" else "wall"
    return {"id": exhibit, "room": "preview", **SAMPLES[kind]}


def _load_builders(args):
    """build_rooms, imported without building, and the sculptures package."""
    # build_rooms parses the command line on import: hand it only the arguments it knows.
    sys.argv = [sys.argv[0], "--", "--plan", args.plan, "--assets", args.assets, "--out", args.out]
    sys.path.insert(0, BLENDER_DIR)
    import build_rooms
    import sculptures
    return build_rooms, sculptures


def _parse_args():
    """The command line after Blender's `--`, with paths made absolute."""
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    p = argparse.ArgumentParser()
    p.add_argument("--plan", required=True)
    p.add_argument("--assets", required=True)
    p.add_argument("--out", required=True)
    p.add_argument("--piece", default="all", help="an exhibit id, or all")
    p.add_argument("--samples", type=int, default=96)
    args = p.parse_args(argv)
    args.plan, args.assets, args.out = (os.path.abspath(path) for path in (args.plan, args.assets, args.out))
    return args


if __name__ == "__main__":
    main()
