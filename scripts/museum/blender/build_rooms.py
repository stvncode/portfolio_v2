"""Builds the museum rooms from the floor plan, bakes their lightmaps and renders reference views.

Run by scripts/museum/build.mjs in headless Blender 5.3:
  Blender -b --factory-startup -P build_rooms.py -- --plan plan.json --assets <dir> --out <dir> [--rooms hall,2.8]

Every room in the plan is built into one scene, so daylight bounces through the archways; the rooms named by
--rooms are baked and exported. Writes to --out:
- <room>.glb: the room's geometry. Materials carry the plan's material ids. UVMap (TEXCOORD_0) tiles the material;
  Lightmap (TEXCOORD_1) addresses the atlas named by the node's `lightmap` extra. Nodes also carry `room`, and
  `exhibit` on frames, mats, glass and canvases (exhibit_<id>__<part>_canvas, with 0..1 UVs). The contributors'
  portraits share one frame, mat, glass and light mesh; their canvases and cards are named by plan.ts.
- <room>-props.glb: the scanned CC0 models and the Christmas tree, its lamps as bare points, with their own textures.
  They cast shadows in the bake but are not in it.
- <room>_lm<i>.png: lightmap atlas i, linear irradiance divided by its `scale`, as 8-bit sRGB.
- sky.png: the sky through the glass, without its sun, tone-mapped like the renders.
- ref_<view>.png: Cycles renders from the plan's views.
- build.json: the plan hash, each room's lightmaps with their scale, texel size and bake time, and the timings.
"""
import argparse
import itertools
import json
import math
import os
import sys
import time

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import sculptures  # noqa: E402

UP = Vector((0, 0, 1))
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "../../.."))
SIDES = ("S", "E", "N", "W")
SHARP_DEG = 35
# Coordinates snap to this grid, so faces of different objects that meet share bit-identical vertices.
SNAP = 4
LUMA = np.array([0.2126, 0.7152, 0.0722], np.float32)
# HDRI texels brighter than this are the sun's disc; they are clipped and the sun lamp replaces them.
SUN_CLIP = 20.0
ARCH_SEGMENTS = 24
# Face attribute marking faces whose lightmap UVs the builder unrolled itself (sweeps), so smart project skips them.
UNROLLED = "lm_unrolled"

HALL = {
    "skirting": 0.32,
    "dado": 1.05,
    # The string course over the arches; the hall's lower and upper lightmap atlases meet under it.
    "string": 6.6,
    "cornice": 0.75,
    "architrave": 0.3,
    "pilaster": {"width": 0.8, "corners": True, "fill": 6.5},
    "coffers": {"cells": 5, "beam": 0.36, "steps": [(0.18, 0.18), (0.0, 0.06), (0.12, 0.12)]},
    # The pyramid's curb, from the coffer plane up to the glass.
    "curb": 0.7,
    "border": 0.6,
    "reveal": 0.35,
}
WING = {
    "skirting": 0.28,
    "dado": None,
    "string": None,
    "cornice": 0.5,
    "architrave": 0.24,
    "pilaster": {"width": 0.6, "corners": False, "fill": None},
    "coffers": None,
    "curb": None,
    "border": None,
    "reveal": 0.35,
}
PILASTER = {"proj": 0.12, "base": 0.36, "base_proj": 0.1, "cap": 0.42}
FRAME = {"mat": 0.03, "canvas": 0.024, "bevel": 0.008, "glass": 0.045, "inset_border": 0.012, "inset_lift": 0.008}
GLAZING_BAR = (0.04, 0.1)
# Share of plain glass's Fresnel reflection that is kept: museum glass is anti-reflective.
GLASS_REFLECTANCE = 0.3
HIP_BAR = (0.08, 0.16)
# Gilt lettering over the hall's archways: capital height and how far the letters stand off the wall.
LETTERING = {"height": 0.4, "depth": 0.02, "spacing": 1.25, "bold": 0.02}
# A sign is at most this much wider than its archway, to stay inside the frieze panel over it.
SIGN_OVERHANG = 0.2
# Heating grilles let into the floor along the walls.
GRILLE = {"length": 1.2, "width": 0.3, "frame": 0.025, "slat": 0.012, "pitch": 0.04, "rise": 0.006, "spacing": 6.0,
          "off_wall": 0.45}
LABEL_DEPTH = 0.008
# Labels get this many times the atlas's texel density: at the room's ~2 cm they are a few noisy texels across.
LABEL_DENSITY = 3.0
LABEL_COLOR = (0.8, 0.78, 0.72)
SLAB_DEPTH = 0.05
# How far lettering without a card of its own floats off what it is on.
LETTERING_GAP = 0.002
# How many lights stand for the bulbs of a model that has hundreds.
BULB_LIGHTS = 28
# The radius of the wash spots, which softens the shadow a frame's moulding casts on its print.
WASH_RADIUS = 0.12

_weld_groups = itertools.count()


def main():
    args = ARGS
    # Progress lines reach build.mjs's log as they happen, not when the bake ends.
    sys.stdout.reconfigure(line_buffering=True)
    plan = json.load(open(args.plan))
    os.makedirs(args.out, exist_ok=True)
    baked = args.rooms.split(",") if args.rooms else [room["id"] for room in plan["rooms"]]
    unknown = set(baked) - {room["id"] for room in plan["rooms"]}
    if unknown:
        raise SystemExit(f"--rooms names rooms the plan doesn't have: {', '.join(sorted(unknown))}")
    stats = {"planHash": plan["hash"], "samples": args.samples, "clamp": args.clamp, "lmSize": args.lm_size,
             "rooms": {}, "timings": {}}
    t0 = time.time()

    bpy.ops.wm.read_factory_settings(use_empty=True)
    this = sys.modules[__name__]
    mats = {name: sculptures.make_material(name, spec, args.assets, this) for name, spec in plan["materials"].items()}
    scene = Scene(mats)
    for room in plan["rooms"]:
        _build_room(scene, room, plan)
        sculptures.build_all(scene, mats, room["sculptures"], this, args.assets)
    sky = _build_lights(plan, args.assets)
    scene.finish()
    stats["timings"]["build"] = _since(t0)
    stats["tris"] = sum(len(p.vertices) - 2 for o in bpy.data.objects if o.type == "MESH" for p in o.data.polygons)

    _setup_cycles(args.samples, args.clamp)
    atlases = _atlases(baked)
    t = time.time()
    texels = {key: _lightmap_uvs(objs, args.lm_size) for key, objs in atlases.items()}
    stats["timings"]["uv"] = _since(t)

    if not args.no_bake:
        denoiser = Denoiser()
        for (room_id, index), objs in atlases.items():
            t = time.time()
            rgb = _bake(objs, args.lm_size, denoiser, os.path.join(args.out, f"{room_id}_lm{index}.exr"))
            name = f"{room_id}_lm{index}.png"
            entry = {"file": name, **_encode_srgb(rgb, os.path.join(args.out, name)), **texels[(room_id, index)],
                     "seconds": _since(t)}
            stats["rooms"].setdefault(room_id, {"lightmaps": []})["lightmaps"].append(entry)
            print(f"baked {room_id} atlas {index}: {entry}")
        _strip_bake_targets()
        stats["timings"]["bake"] = round(sum(lm["seconds"] for r in stats["rooms"].values() for lm in r["lightmaps"]), 2)

    t = time.time()
    for room_id in baked:
        _export_room(room_id, args.out)
    _save_sky(sky, plan, os.path.join(args.out, "sky.png"))
    stats["timings"]["export"] = _since(t)

    if args.render_samples:
        t = time.time()
        _render_views(plan, args)
        stats["timings"]["renders"] = _since(t)
    stats["timings"]["total"] = _since(t0)
    stats["files"] = {f: os.path.getsize(os.path.join(args.out, f)) for f in sorted(os.listdir(args.out))}
    if not args.no_bake:
        _write_build_json(stats, os.path.join(args.out, "build.json"))
    print("BUILD_STATS", json.dumps(stats))


class Scene:
    """Hands out one mesh builder per room and part, and turns them into objects at the end."""

    def __init__(self, mats):
        self.mats = mats
        self.builders = {}

    def part(self, room_id, name, lightmap=0, **props):
        """The builder for a room's part; baked parts land in lightmap atlas `lightmap`."""
        key = name if name.startswith((f"{room_id}_", "exhibit_", "walltext_")) else f"{room_id}_{name}"
        if key not in self.builders:
            self.builders[key] = MeshBuilder(key, {"room": room_id, "lightmap": lightmap, **props})
        return self.builders[key]

    def finish(self):
        """Builds every object; parts with only unbaked materials drop their lightmap index."""
        coll = bpy.context.scene.collection
        for builder in self.builders.values():
            obj = builder.finish(coll)
            if builder.clear:
                # Vinyl lettering: the paint around the letters bakes as if the card weren't there.
                obj.visible_shadow = obj.visible_diffuse = obj.visible_glossy = False
            if builder.name.endswith("_light"):
                # A picture light's own lamp and the wash from the ceiling would throw its hood's shadow over the print.
                obj.visible_shadow = False


class MeshBuilder:
    """Accumulates welded faces with per-face material and UV0 (explicit, or box-projected at the material's tile size).
    Faces may bring their own lightmap UVs in metres; the rest are unwrapped later."""

    def __init__(self, name, props):
        self.name, self.props = name, props
        # Lettering without a card of its own: it leaves no trace in the bake.
        self.clear = False
        self.bm = bmesh.new()
        self.uv = self.bm.loops.layers.uv.new("UVMap")
        self.lm = self.bm.loops.layers.uv.new("Lightmap")
        self.box = self.bm.faces.layers.int.new("boxuv")
        self.unrolled = self.bm.faces.layers.int.new(UNROLLED)
        self.mats, self.vmap = [], {}

    def face(self, pts, mat, normal=None, uvs=None, group=None, lm_uvs=None):
        """Adds a planar polygon; `normal` picks which way it faces."""
        keys = [_snap(p) for p in pts]
        keep = [i for i in range(len(keys)) if keys[i] != keys[i - 1]]
        keys = [keys[i] for i in keep]
        uvs = [uvs[i] for i in keep] if uvs else None
        lm_uvs = [lm_uvs[i] for i in keep] if lm_uvs else None
        if len(keys) < 3 or len(set(keys)) < len(keys):
            return None
        if normal is not None and _newell([Vector(k) for k in keys]).dot(Vector(normal)) < 0:
            keys.reverse()
            uvs = uvs[::-1] if uvs else None
            lm_uvs = lm_uvs[::-1] if lm_uvs else None
        try:
            f = self.bm.faces.new([self._vert(k, group) for k in keys])
        except ValueError:
            return None
        if mat not in self.mats:
            self.mats.append(mat)
        f.material_index = self.mats.index(mat)
        f.smooth = True
        f[self.box] = 0 if uvs else 1
        f[self.unrolled] = 1 if lm_uvs else 0
        for loop, uv in zip(f.loops, uvs or []):
            loop[self.uv].uv = uv
        for loop, uv in zip(f.loops, lm_uvs or []):
            loop[self.lm].uv = uv
        return f

    def finish(self, collection):
        """Links the mesh as an object, or nothing if empty."""
        bm = self.bm
        if not bm.faces:
            bm.free()
            return None
        bm.normal_update()
        for f in bm.faces:
            if not f[self.box]:
                continue
            tile = self.mats[f.material_index]["tileM"]
            ax = max(range(3), key=lambda i: abs(f.normal[i]))
            for loop in f.loops:
                c = loop.vert.co
                uv = (c.y, c.z) if ax == 0 else (c.x, c.z) if ax == 1 else (c.x, c.y)
                loop[self.uv].uv = (uv[0] / tile, uv[1] / tile)
        limit = math.radians(SHARP_DEG)
        for e in bm.edges:
            e.smooth = len(e.link_faces) == 2 and e.calc_face_angle(0) < limit
        me = bpy.data.meshes.new(self.name)
        bm.to_mesh(me)
        bm.free()
        for m in self.mats:
            me.materials.append(m)
        obj = bpy.data.objects.new(self.name, me)
        collection.objects.link(obj)
        flags = {bool(m["bake"]) for m in self.mats}
        if len(flags) > 1:
            raise ValueError(f"{self.name} mixes baked and unbaked materials: {[m.name for m in self.mats]}")
        obj["bake"] = flags.pop()
        for k, v in self.props.items():
            if k != "lightmap" or obj["bake"]:
                obj[k] = v
        if not obj["bake"]:
            me.uv_layers.remove(me.uv_layers["Lightmap"])
        me.uv_layers.active = me.uv_layers["UVMap"]
        me.uv_layers["UVMap"].active_render = True
        return obj

    def _vert(self, key, group):
        """The welded vertex at a snapped position."""
        k = (*key, group)
        if k not in self.vmap:
            self.vmap[k] = self.bm.verts.new(key)
        return self.vmap[k]


# ---------------------------------------------------------------- materials

def _material(name, spec, assets):
    """A Principled material from a plan material: tiling CC0 texture, flat colour, or glass."""
    m = bpy.data.materials.new(name)
    m.use_backface_culling = not spec.get("glass")
    m["bake"] = spec.get("bake", True)
    m["tileM"] = 1.0
    if spec.get("glass"):
        _glass_nodes(m)
        return m
    nt = m.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    bsdf.inputs["Metallic"].default_value = spec.get("metallic", 0.0)
    if "texture" not in spec:
        bsdf.inputs["Base Color"].default_value = (*spec["color"], 1)
        bsdf.inputs["Roughness"].default_value = spec.get("roughness", 0.5)
        return m
    tdir = os.path.join(assets, "textures", spec["texture"])
    info = json.load(open(os.path.join(tdir, "info.json")))
    m["tileM"] = spec.get("tileM") or (info.get("sizeM") or [1.0])[0]
    m["texture"] = spec["texture"]
    if "color" in spec:
        bsdf.inputs["Base Color"].default_value = (*spec["color"], 1)
    else:
        color = _tex(nt, os.path.join(tdir, "diff.jpg"), "sRGB").outputs["Color"]
        if "saturation" in spec:
            hsv = nt.nodes.new("ShaderNodeHueSaturation")
            hsv.inputs["Saturation"].default_value = spec["saturation"]
            nt.links.new(color, hsv.inputs["Color"])
            color = hsv.outputs["Color"]
        if spec.get("tint"):
            mix = nt.nodes.new("ShaderNodeMix")
            mix.data_type, mix.blend_type = "RGBA", "MULTIPLY"
            mix.inputs["Factor"].default_value = 1.0
            nt.links.new(color, mix.inputs["A"])
            mix.inputs["B"].default_value = (*spec["tint"], 1)
            color = mix.outputs["Result"]
        nt.links.new(color, bsdf.inputs["Base Color"])
    rough = _tex(nt, os.path.join(tdir, "rough.jpg"), "Non-Color").outputs["Color"]
    if spec.get("roughnessScale"):
        mul = nt.nodes.new("ShaderNodeMath")
        mul.operation = "MULTIPLY"
        mul.inputs[1].default_value = spec["roughnessScale"]
        nt.links.new(rough, mul.inputs[0])
        rough = mul.outputs["Value"]
    nt.links.new(rough, bsdf.inputs["Roughness"])
    nmap = nt.nodes.new("ShaderNodeNormalMap")
    nmap.inputs["Strength"].default_value = spec.get("normalStrength", 1.0)
    nt.links.new(_tex(nt, os.path.join(tdir, "nor_gl.jpg"), "Non-Color").outputs["Color"], nmap.inputs["Color"])
    nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])
    metal = os.path.join(tdir, "metal.jpg")
    if spec.get("metallic") and os.path.exists(metal):
        nt.links.new(_tex(nt, metal, "Non-Color").outputs["Color"], bsdf.inputs["Metallic"])
    return m


def _canvas_material(mesh, image):
    """A matte print showing the screenshot, or a blank card when the plan has none yet."""
    m = bpy.data.materials.new(f"canvas:{mesh}")
    m.use_backface_culling = True
    m["bake"], m["tileM"] = True, 1.0
    nt = m.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    bsdf.inputs["Roughness"].default_value = 0.55
    if not image:
        bsdf.inputs["Base Color"].default_value = (0.6, 0.6, 0.58, 1)
        return m
    img = bpy.data.images.load(os.path.join(ROOT, image), check_existing=True)
    if img.size[0] > 1600:
        img.scale(1600, int(1600 * img.size[1] / img.size[0]))
    node = nt.nodes.new("ShaderNodeTexImage")
    node.image = img
    nt.links.new(node.outputs["Color"], bsdf.inputs["Base Color"])
    return m


def _text_material(mesh, color):
    """A matte card the browser prints text on; the bake only needs its colour."""
    m = bpy.data.materials.new(f"text:{mesh}")
    m.use_backface_culling = True
    m["bake"], m["tileM"] = True, 1.0
    bsdf = m.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (*color, 1)
    bsdf.inputs["Roughness"].default_value = 0.7
    return m


def _glass_nodes(m):
    """Clear low-reflection glass: transparent, with a dimmed Fresnel sheen; light and shadows pass through."""
    nt = m.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    mix = nt.nodes.new("ShaderNodeMixShader")
    fresnel = nt.nodes.new("ShaderNodeFresnel")
    fresnel.inputs["IOR"].default_value = 1.5
    dim = nt.nodes.new("ShaderNodeMath")
    dim.operation = "MULTIPLY"
    dim.inputs[1].default_value = GLASS_REFLECTANCE
    gloss = nt.nodes.new("ShaderNodeBsdfGlossy")
    gloss.inputs["Roughness"].default_value = 0.03
    nt.links.new(fresnel.outputs["Fac"], dim.inputs[0])
    nt.links.new(dim.outputs["Value"], mix.inputs["Fac"])
    nt.links.new(nt.nodes.new("ShaderNodeBsdfTransparent").outputs["BSDF"], mix.inputs[1])
    nt.links.new(gloss.outputs["BSDF"], mix.inputs[2])
    nt.links.new(mix.outputs["Shader"], out.inputs["Surface"])
    m.surface_render_method = "BLENDED"


def _tex(nt, path, colorspace):
    """An image texture node."""
    node = nt.nodes.new("ShaderNodeTexImage")
    node.image = bpy.data.images.load(path, check_existing=True)
    node.image.colorspace_settings.name = colorspace
    return node


# ---------------------------------------------------------------- rooms

def _build_room(scene, room, plan):
    """The room's shell, mouldings, exhibits, props and models."""
    style = _style(room)
    rid, mats, fin = room["id"], scene.mats, room["finish"]
    frames = _wall_frames(room)
    H, Hc = room["height"], _ceiling_plane(room)
    upper = 1 if style["string"] else 0
    lower_shell = scene.part(rid, "shell")
    upper_shell = scene.part(rid, "shell_upper", upper) if upper else lower_shell
    wall_m, floor_m, ceil_m, trim_m = (mats[fin[k]] for k in ("walls", "floor", "ceiling", "trim"))
    stone_m = mats["marble"]

    xs, ys = _ceiling(upper_shell, room, style, Hc, H, ceil_m)
    _walls(lower_shell, upper_shell, room, frames, Hc, xs, ys, style["string"], wall_m)
    _floor(lower_shell, room, frames, style["border"], floor_m, stone_m)
    for op in room["openings"]:
        if op["reveal"]:
            depth = style["reveal"] if op["door"] else plan["wallThickness"]
            _reveal(lower_shell, frames[op["wall"]], op, depth, stone_m, mats["door"] if op["door"] else None)
            if op["door"]:
                _door(scene.part(rid, "trim"), scene.part(rid, "fittings"), frames[op["wall"]], op, depth, mats)

    if room["pyramid"]:
        _pyramid(scene.part(rid, "fittings"), room["pyramid"], Hc + style["curb"], mats)
    for sk in room["skylights"]:
        _skylight_glazing(scene.part(rid, "fittings"), sk, H + sk["well"], mats)

    _mouldings(scene, room, frames, style, Hc, mats)
    _floor_grilles(scene.part(rid, "fittings"), room, frames, style, mats)
    for op in room["openings"]:
        if op.get("sign") and style["string"]:
            _lettering(scene.part(rid, "fittings"), frames[op["wall"]], op["offset"], sum(_frieze(style, Hc)) / 2, op["sign"],
                       op["width"] + SIGN_OVERHANG, mats["gilt"])
    if room["panel"]:
        _entrance_panel(scene.part(rid, "props"), room["panel"], mats[fin["accent"]], trim_m)
    if room["wallText"]:
        _text_card(scene, rid, room["wallText"], LETTERING_GAP, plan["materials"][fin.get("accent", fin["walls"])]["color"],
                   clear=True)
    for piece in room["floorPieces"]:
        _floor_plinth(scene.part(rid, "props"), scene.part(rid, "fittings"), piece, mats)
    for ex in room["exhibits"]:
        _exhibit(scene, rid, ex, mats)
    for portrait in room["portraits"]:
        _portrait(scene, rid, portrait, mats)
    if room["slab"]:
        _slab(scene, rid, room["slab"], mats)
    for card in room["cards"]:
        _text_card(scene, rid, card, LETTERING_GAP, plan["materials"]["dark_marble"]["tint"], clear=True)
    for pr in room["props"]:
        _prop(scene, rid, pr, mats, H)


def _style(room):
    """The hall's architecture or a wing's."""
    return HALL if room["id"] == "hall" else WING


def _ceiling_plane(room):
    """Height of the flat ceiling: under the coffers where there are any."""
    coffers = _style(room)["coffers"]
    return room["height"] - sum(rise for rise, _ in coffers["steps"]) if coffers else room["height"]


def _wall_frames(room):
    """Per wall: its middle at floor level, the tangent to the right seen from inside, the inward normal, its length."""
    (x0, x1), (y0, y1) = room["x"], room["y"]
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    return {
        "N": (Vector((cx, y1, 0)), Vector((1, 0, 0)), Vector((0, -1, 0)), x1 - x0),
        "S": (Vector((cx, y0, 0)), Vector((-1, 0, 0)), Vector((0, 1, 0)), x1 - x0),
        "E": (Vector((x1, cy, 0)), Vector((0, -1, 0)), Vector((-1, 0, 0)), y1 - y0),
        "W": (Vector((x0, cy, 0)), Vector((0, 1, 0)), Vector((1, 0, 0)), y1 - y0),
    }


def _wp(frame, s, z, d=0.0):
    """A point `s` along a wall, `z` up and `d` out into the room."""
    c, t, n, _ = frame
    return c + t * s + UP * z + n * d


def _opening_outline(op, segs=ARCH_SEGMENTS):
    """(s, z) outline from the left jamb foot, over the top, to the right jamb foot."""
    a, b = op["offset"] - op["width"] / 2, op["offset"] + op["width"] / 2
    pts = [(a, 0.0), (a, op["spring"])]
    r = op["width"] / 2
    for i in range(1, segs):
        th = math.pi * (1 - i / segs)
        pts.append((op["offset"] + r * math.cos(th), op["spring"] + r * math.sin(th)))
    return pts + [(b, op["spring"]), (b, 0.0)]


def _ceiling(b, room, style, Hc, H, mat):
    """The ceiling at Hc with its coffers and light wells, as a grid of cells so every edge is shared.
    Returns the grid lines, which the wall tops must carry too."""
    (x0, x1), (y0, y1) = room["x"], room["y"]
    holes = []
    for sk in room["skylights"]:
        (cx, cy), (w, d) = sk["center"], sk["size"]
        holes.append(((cx - w / 2, cx + w / 2, cy - d / 2, cy + d / 2), [(sk["well"], 0.0)], False))
    if room["pyramid"]:
        (cx, cy), half = room["pyramid"]["center"], room["pyramid"]["base"] / 2
        holes.append(((cx - half, cx + half, cy - half, cy + half), [(style["curb"], 0.0)], False))
    if style["coffers"]:
        holes += [(rect, style["coffers"]["steps"], True) for rect in _coffer_rects(room, style)]
    xs = sorted({round(v, SNAP) for v in [x0, x1] + [h[0][i] for h in holes for i in (0, 1)]})
    ys = sorted({round(v, SNAP) for v in [y0, y1] + [h[0][i] for h in holes for i in (2, 3)]})
    for xa, xb in zip(xs, xs[1:]):
        for ya, yb in zip(ys, ys[1:]):
            mx, my = (xa + xb) / 2, (ya + yb) / 2
            if any(r[0] < mx < r[1] and r[2] < my < r[3] for r, _, _ in holes):
                continue
            b.face([(xa, ya, Hc), (xb, ya, Hc), (xb, yb, Hc), (xa, yb, Hc)], mat, normal=-UP)
    for rect, steps, top in holes:
        _pocket(b, rect, steps, top, xs, ys, Hc, mat)
    return xs, ys


def _coffer_rects(room, style):
    """Coffers on a grid whose beams frame the pyramid's opening, stopping a cornice's width short of the walls."""
    c = style["coffers"]
    (x0, x1), (y0, y1) = room["x"], room["y"]
    (cx, cy), half = room["pyramid"]["center"], room["pyramid"]["base"] / 2
    pitch = (2 * half + c["beam"]) / c["cells"]
    edge = half + c["beam"] / 2
    margin = style["cornice"] + 0.4

    def lines(centre, lo, hi):
        first = centre - edge
        below = math.floor((first - lo - margin) / pitch)
        above = math.floor((hi - margin - first) / pitch)
        return [first + i * pitch for i in range(-below, above + 1)]

    gx, gy = lines(cx, x0, x1), lines(cy, y0, y1)
    rects = []
    for xa, xb in zip(gx, gx[1:]):
        for ya, yb in zip(gy, gy[1:]):
            r = (xa + c["beam"] / 2, xb - c["beam"] / 2, ya + c["beam"] / 2, yb - c["beam"] / 2)
            if abs((r[0] + r[1]) / 2 - cx) < half and abs((r[2] + r[3]) / 2 - cy) < half:
                continue
            rects.append(r)
    return rects


def _pocket(b, rect, steps, top, xs, ys, z, mat):
    """A recess up from the ceiling: each step rises and steps in; the first carries the grid points on its rim."""
    xa, xb, ya, yb = rect
    centre = Vector(((xa + xb) / 2, (ya + yb) / 2, 0))
    ring = [(xa, ya), (xb, ya), (xb, yb), (xa, yb)]
    for level, (rise, inset) in enumerate(steps):
        xa, xb, ya, yb = xa + inset, xb - inset, ya + inset, yb - inset
        inner = [(xa, ya), (xb, ya), (xb, yb), (xa, yb)]
        for k in range(4):
            p, q = ring[k], ring[(k + 1) % 4]
            bottom = _edge_points(p, q, xs, ys) if level == 0 else [p, q]
            pts = [(x, y, z) for x, y in bottom] + [(inner[(k + 1) % 4][0], inner[(k + 1) % 4][1], z + rise),
                                                   (inner[k][0], inner[k][1], z + rise)]
            mid = Vector(((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, 0))
            inward = (centre - mid).normalized()
            # Rising faces lean in toward the middle and down; flat steps face straight down.
            b.face(pts, mat, normal=inward * rise - UP * inset if rise else -UP)
        ring, z = inner, z + rise
    if top:
        b.face([(x, y, z) for x, y in ring], mat, normal=-UP)


def _edge_points(p, q, xs, ys):
    """The points from p to q, with every grid line that crosses the edge in between."""
    if abs(p[1] - q[1]) < 1e-9:
        inner = [x for x in xs if min(p[0], q[0]) + 1e-6 < x < max(p[0], q[0]) - 1e-6]
        inner.sort(reverse=q[0] < p[0])
        return [p] + [(x, p[1]) for x in inner] + [q]
    inner = [y for y in ys if min(p[1], q[1]) + 1e-6 < y < max(p[1], q[1]) - 1e-6]
    inner.sort(reverse=q[1] < p[1])
    return [p] + [(p[0], y) for y in inner] + [q]


def _walls(lower, upper, room, frames, Hc, xs, ys, split, mat):
    """Each wall as one polygon with its openings, or two when the room splits its atlas at `split`.
    The floor edge carries the opening feet and the top edge carries every ceiling grid vertex."""
    for side in SIDES:
        fr = frames[side]
        L = fr[3]
        ops = sorted((o for o in room["openings"] if o["wall"] == side), key=lambda o: o["offset"])
        grid = xs if side in ("N", "S") else ys
        origin = fr[0].x if side in ("N", "S") else fr[0].y
        sign = fr[1].x if side in ("N", "S") else fr[1].y
        top = sorted({round((g - origin) * sign, SNAP) for g in grid}, reverse=True)
        bottom = [(-L / 2, 0.0)]
        for op in ops:
            bottom += _opening_outline(op)
        bottom.append((L / 2, 0.0))
        if split:
            if any(op["spring"] + op["width"] / 2 > split for op in ops):
                raise ValueError(f"an opening in {room['id']} {side} rises past the atlas split")
            lower.face([_wp(fr, s, z) for s, z in bottom + [(L / 2, split), (-L / 2, split)]], mat, normal=fr[2])
            upper.face([_wp(fr, s, z) for s, z in [(-L / 2, split), (L / 2, split)] + [(s, Hc) for s in top]],
                       mat, normal=fr[2])
        else:
            lower.face([_wp(fr, s, z) for s, z in bottom + [(s, Hc) for s in top]], mat, normal=fr[2])


def _floor(b, room, frames, border, field_m, border_m):
    """The floor, with every opening foot on its edge; optionally a stone band round a field."""
    perimeter = []
    for side in SIDES:
        fr = frames[side]
        L = fr[3]
        ops = sorted((o for o in room["openings"] if o["wall"] == side), key=lambda o: -o["offset"])
        run = [_wp(fr, L / 2, 0)]
        for op in ops:
            run += [_wp(fr, op["offset"] + op["width"] / 2, 0), _wp(fr, op["offset"] - op["width"] / 2, 0)]
        perimeter.append(run)
    if not border:
        b.face([p for run in perimeter for p in run], field_m, normal=UP)
        return
    (x0, x1), (y0, y1) = room["x"], room["y"]
    inner = {"S": [(x0 + border, y0 + border), (x1 - border, y0 + border)],
             "E": [(x1 - border, y0 + border), (x1 - border, y1 - border)],
             "N": [(x1 - border, y1 - border), (x0 + border, y1 - border)],
             "W": [(x0 + border, y1 - border), (x0 + border, y0 + border)]}
    for i, side in enumerate(SIDES):
        outer = perimeter[i] + [perimeter[(i + 1) % 4][0]]
        b.face(outer + [Vector((x, y, 0)) for x, y in reversed(inner[side])], border_m, normal=UP)
    b.face([(x0 + border, y0 + border, 0), (x1 - border, y0 + border, 0), (x1 - border, y1 - border, 0),
            (x0 + border, y1 - border, 0)], field_m, normal=UP)


def _reveal(b, fr, op, depth, stone_m, door_m):
    """The opening's stone jambs, soffit and threshold through the wall, closed by a door if it has one."""
    outline = [_wp(fr, s, z) for s, z in _opening_outline(op)]
    back = -fr[2] * depth
    center = _wp(fr, op["offset"], op["spring"])
    for p, q in zip(outline, outline[1:]):
        if p.z < 1e-4 and q.z < 1e-4:
            continue
        want = center - (p + q) / 2
        want -= fr[2] * want.dot(fr[2])
        b.face([p, q, q + back, p + back], stone_m, normal=want)
    a, e = outline[0], outline[-1]
    b.face([a, e, e + back, a + back], stone_m, normal=UP)
    if door_m:
        b.face([p + back for p in outline], door_m, normal=fr[2])


def _door(trim, fittings, fr, op, depth, mats):
    """A closed double door on the door face at `depth`: moulded, fielded panels on each leaf, the meeting stile and
    brass pulls."""
    d = -depth
    s0, w, spring = op["offset"], op["width"], op["spring"]
    door_m = mats["door"]
    place = lambda p: _wp(fr, p[0], p[2], p[1])  # noqa: E731
    _cuboid(trim, place, (s0 - 0.035, d, 0.0), (s0 + 0.035, d + 0.03, spring + w / 2 - 0.03), door_m, skip="-y")
    leaf, r = w / 2 - 0.035, w / 2
    stile = 0.16 * leaf + 0.07
    lower = (0.45, 0.45 + 0.27 * spring)
    upper = (lower[1] + 0.3, spring - 0.1)
    # The head panel stops a rail short of where the arch meets the leaf's outer stile.
    head = (spring + 0.25, spring + math.sqrt(r * r - (r - stile) ** 2) - 0.3)
    for sign in (-1, 1):
        a, b = sorted((s0 + sign * (0.035 + stile), s0 + sign * (r - stile)))
        for z0, z1 in (lower, upper, head):
            if z1 - z0 < 0.3:
                continue
            rect = [place((s, d, z)) for s, z in ((a, z0), (b, z0), (b, z1), (a, z1))]
            _sweep(trim, rect, True, _panel_profile(0.08, 0.035), fr[2], door_m,
                   hint=rect[0] - place(((a + b) / 2, d, (z0 + z1) / 2)))
            _field(trim, place, (a, z0), (b, z1), d, 0.08, 0.025, door_m)
    for sign in (-1, 1):
        sp = s0 + sign * 0.13
        _cuboid(fittings, place, (sp - 0.014, d + 0.06, 0.92), (sp + 0.014, d + 0.088, 1.48), mats["brass"])
        for z in (0.98, 1.42):
            _cuboid(fittings, place, (sp - 0.01, d, z - 0.01), (sp + 0.01, d + 0.06, z + 0.01), mats["brass"], skip="-y")


def _field(b, place, lo, hi, d, inset, rise, mat):
    """A raised field filling a panel: bevels rise `rise` over `inset` from the door face to a flat front."""
    (a, z0), (b_, z1) = lo, hi
    back = [(a, z0), (b_, z0), (b_, z1), (a, z1)]
    front = [(a + inset, z0 + inset), (b_ - inset, z0 + inset), (b_ - inset, z1 - inset), (a + inset, z1 - inset)]
    out = place((0, 1, 0)) - place((0, 0, 0))
    centre = place(((a + b_) / 2, d, (z0 + z1) / 2))
    group = next(_weld_groups)
    for k in range(4):
        j = (k + 1) % 4
        pts = [place((s, d, z)) for s, z in (back[k], back[j])] + [place((s, d + rise, z)) for s, z in (front[j], front[k])]
        mid = (pts[0] + pts[1]) / 2
        b.face(pts, mat, normal=(mid - centre).normalized() * rise + out * inset, group=group)
    b.face([place((s, d + rise, z)) for s, z in front], mat, normal=out, group=group)


def _pyramid(b, pyr, base_z, mats):
    """Four glass faces from the curb to the apex, with glazing bars in `bays` and heavier hips."""
    (cx, cy), half, apex = pyr["center"], pyr["base"] / 2, Vector((pyr["center"][0], pyr["center"][1], pyr["apex"]))
    corners = [Vector((cx + sx * half, cy + sy * half, base_z)) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    centre = Vector((cx, cy, base_z))
    for i in range(4):
        p, q = corners[i], corners[(i + 1) % 4]
        out = (((p + q) / 2) - centre).normalized()
        b.face([p, q, apex], mats["glass"], normal=out + UP)
        normal = (q - p).cross(apex - p).normalized()
        inward = -normal if normal.dot(out) > 0 else normal
        bays = pyr["bays"]
        for k in range(1, bays):
            t = k / bays
            _bar(b, p.lerp(q, t), apex, inward, *GLAZING_BAR, mats["steel"])
            _bar(b, p.lerp(apex, t), q.lerp(apex, t), inward, *GLAZING_BAR, mats["steel"])
        _bar(b, p, apex, inward, *HIP_BAR, mats["steel"])
        _bar(b, p, q, inward, *HIP_BAR, mats["steel"])


def _skylight_glazing(b, sk, top, mats):
    """Flat glass a little under the well's top, clear or frosted, on a grid of bars."""
    (cx, cy), (w, d) = sk["center"], sk["size"]
    xa, xb, ya, yb = cx - w / 2, cx + w / 2, cy - d / 2, cy + d / 2
    gz = top - 0.06
    b.face([(xa, ya, gz), (xb, ya, gz), (xb, yb, gz), (xa, yb, gz)], mats["frosted_glass" if sk["frosted"] else "glass"],
           normal=-UP)
    nx, ny = max(1, round(w / 0.75)), max(1, round(d / 0.75))
    for i in range(1, nx):
        x = xa + w * i / nx
        _box(b, (x - 0.02, ya, gz - 0.09), (x + 0.02, yb, gz), mats["steel"])
    for j in range(1, ny):
        y = ya + d * j / ny
        _box(b, (xa, y - 0.02, gz - 0.09), (xb, y + 0.02, gz), mats["steel"])


# ---------------------------------------------------------------- mouldings

def _mouldings(scene, room, frames, style, Hc, mats):
    """Skirting, dado, pilasters, architraves, string course, cornice, panelling and well frames."""
    rid = room["id"]
    trim_m = mats[room["finish"]["trim"]]
    upper = 1 if style["string"] else 0
    lower, top = scene.part(rid, "trim"), scene.part(rid, "trim_upper", upper) if upper else scene.part(rid, "trim")
    aw, pw = style["architrave"], style["pilaster"]["width"]
    pilasters = {side: _pilaster_positions(room, side, frames[side][3], style) for side in SIDES}
    openings = {side: [(o["offset"] - o["width"] / 2 - aw, o["offset"] + o["width"] / 2 + aw)
                       for o in room["openings"] if o["wall"] == side] for side in SIDES}

    for op in room["openings"]:
        fr = frames[op["wall"]]
        pts = [_wp(fr, s, z) for s, z in _opening_outline(op)]
        _sweep(lower, pts, False, _architrave_profile(aw), fr[2], trim_m, hint=pts[0] - _wp(fr, op["offset"], op["spring"]))

    base_w = pw / 2 + PILASTER["base_proj"]
    skirting_cuts = {s: openings[s] + [(p - base_w, p + base_w) for p in pilasters[s]] for s in SIDES}
    for run, closed in _perimeter_runs(frames, skirting_cuts, 0.0):
        _sweep(lower, run, closed, _skirting_profile(style["skirting"]), UP, trim_m, side=1, caps=not closed)
    if style["dado"]:
        dado_cuts = {s: openings[s] + [(p - pw / 2, p + pw / 2) for p in pilasters[s]] for s in SIDES}
        for run, closed in _perimeter_runs(frames, dado_cuts, style["dado"]):
            _sweep(lower, run, closed, _rail_profile(0.075, 0.045), UP, trim_m, side=1, caps=not closed)

    cap_z = (style["string"] or min(o["spring"] + o["width"] / 2 for o in room["openings"]) + aw + 0.2) - PILASTER["cap"]
    for side in SIDES:
        for s in pilasters[side]:
            _pilaster(lower, frames[side], s, pw, cap_z, trim_m)

    (x0, x1), (y0, y1) = room["x"], room["y"]
    centre = Vector(((x0 + x1) / 2, (y0 + y1) / 2, 0))
    loop = lambda z: [Vector((x0, y0, z)), Vector((x1, y0, z)), Vector((x1, y1, z)), Vector((x0, y1, z))]  # noqa: E731
    if style["string"]:
        ring = loop(style["string"])
        _sweep(top, ring, True, _string_profile(0.32, 0.24), UP, trim_m, hint=centre - (ring[0] + ring[1]) / 2)
    ring = loop(Hc)
    _sweep(top, ring, True, _cornice_profile(style["cornice"]), UP, trim_m, hint=centre - (ring[0] + ring[1]) / 2)

    if style["dado"]:
        _hall_panels(lower, top, frames, pilasters, openings, style, Hc, pw, trim_m)

    wells = [((s["center"][0], s["center"][1]), (s["size"][0] / 2, s["size"][1] / 2), 0.3) for s in room["skylights"]]
    if room["pyramid"]:
        half = room["pyramid"]["base"] / 2
        wells.append((tuple(room["pyramid"]["center"]), (half, half), style["coffers"]["beam"] - 0.04))
    for (cx, cy), (hx, hy), width in wells:
        ring = [Vector((cx - hx, cy - hy, Hc)), Vector((cx + hx, cy - hy, Hc)), Vector((cx + hx, cy + hy, Hc)),
                Vector((cx - hx, cy + hy, Hc))]
        _sweep(top, ring, True, _panel_profile(width, 0.07), -UP, trim_m, hint=ring[0] - Vector((cx, cy, Hc)))


def _pilaster_positions(room, side, L, style):
    """Where a wall's pilasters stand: flanking each opening, near the corners, and filling long gaps."""
    p = style["pilaster"]
    pos = []
    if p["corners"]:
        pos += [-(L / 2 - 0.3 - p["width"] / 2), L / 2 - 0.3 - p["width"] / 2]
    for op in room["openings"]:
        if op["wall"] == side:
            flank = op["width"] / 2 + style["architrave"] + 0.3 + p["width"] / 2
            pos += [op["offset"] - flank, op["offset"] + flank]
    pos.sort()
    if p["fill"]:
        filled = []
        for a, b in zip(pos, pos[1:]):
            n = math.floor((b - a) / p["fill"])
            filled += [a + (b - a) * i / (n + 1) for i in range(1, n + 1)]
        pos = sorted(pos + filled)
    return pos


def _pilaster(b, fr, s, w, cap_z, mat):
    """A flat pilaster: moulded base, shaft and capital, standing `PILASTER.proj` off the wall."""
    proj, base, cap = PILASTER["proj"], PILASTER["base"], PILASTER["cap"]
    shaft = [_wp(fr, s, base), _wp(fr, s, cap_z)]
    section = [(w / 2, 0.0), (w / 2, proj), (-w / 2, proj), (-w / 2, 0.0)]
    _sweep(b, shaft, False, section, fr[2], mat, hint=fr[1])
    for z, profile in ((0.0, _pilaster_base_profile()), (cap_z, _capital_profile(cap))):
        path = [_wp(fr, s - w / 2, z, 0), _wp(fr, s - w / 2, z, proj), _wp(fr, s + w / 2, z, proj), _wp(fr, s + w / 2, z, 0)]
        _sweep(b, path, False, profile, UP, mat, hint=path[0] - _wp(fr, s, z, 0))


def _frieze(style, Hc):
    """Bottom and top of the hall's frieze panels, between the string course and the cornice."""
    return style["string"] + 0.32 + 0.45, Hc - style["cornice"] - 0.4


def _hall_panels(lower, upper, frames, pilasters, openings, style, Hc, pw, mat):
    """Moulded panels in each bay between pilasters: wainscot under the dado, tall panels over it, and a frieze row."""
    for side in SIDES:
        fr = frames[side]
        pos = pilasters[side]
        for a, b in zip(pos, pos[1:]):
            lo, hi = a + pw / 2 + 0.3, b - pw / 2 - 0.3
            if hi - lo < 0.8:
                continue
            blocked = any(oa < hi and ob > lo for oa, ob in openings[side])
            rows = [(upper, *_frieze(style, Hc))]
            if not blocked:
                rows += [(lower, style["skirting"] + 0.12, style["dado"] - 0.12),
                         (lower, style["dado"] + 0.5, style["string"] - 0.55)]
            for b_, z0, z1 in rows:
                rect = [_wp(fr, s, z) for s, z in ((lo, z0), (hi, z0), (hi, z1), (lo, z1))]
                _sweep(b_, rect, True, _panel_profile(0.07, 0.025), fr[2], mat,
                       hint=rect[0] - _wp(fr, (lo + hi) / 2, (z0 + z1) / 2))


def _perimeter_runs(frames, cuts, z):
    """Runs round the walls at height z, counter-clockwise, broken at each wall's (from, to) cuts.
    Yields (points, closed)."""
    runs, current = [], []
    for side in SIDES:
        fr = frames[side]
        current.append(_wp(fr, fr[3] / 2, z))
        for a, b in sorted(_merge(cuts.get(side, [])), key=lambda c: -c[1]):
            current.append(_wp(fr, b, z))
            runs.append(current)
            current = [_wp(fr, a, z)]
    if not runs:
        return [(current, True)]
    runs[0] = current + runs[0]
    return [(run, False) for run in runs if sum((q - p).length for p, q in zip(run, run[1:])) > 0.05]


def _merge(intervals):
    """Overlapping intervals merged."""
    out = []
    for a, b in sorted(intervals):
        if out and a <= out[-1][1]:
            out[-1] = (out[-1][0], max(out[-1][1], b))
        else:
            out.append((a, b))
    return out


# ---------------------------------------------------------------- exhibits

def _exhibit(scene, rid, ex, mats):
    """A framed print with its label card beside it."""
    mat = _framed(scene, rid, ex, f"exhibit_{ex['id']}", mats, exhibit=ex["id"])
    _text_card(scene, rid, ex["label"], LABEL_DEPTH, LABEL_COLOR, edge=(mat, mats["passe_partout"]))


def _portrait(scene, rid, portrait, mats):
    """A contributor's frame, or the empty one, with its lettering on the passe-partout under the picture."""
    _framed(scene, rid, portrait, "portraits", mats)
    x, y, w, h = portrait["lettering"]["rect"]
    center = Vector(portrait["center"]) + Vector(portrait["right"]) * x + UP * y
    card = {**portrait, "mesh": portrait["lettering"]["mesh"], "center": center, "size": (w, h)}
    _text_card(scene, rid, card, FRAME["mat"] + LETTERING_GAP, LABEL_COLOR, clear=True)


def _slab(scene, rid, slab, mats):
    """A slab on a wall, lettered all over."""
    c, n, r = Vector(slab["center"]), Vector(slab["normal"]), Vector(slab["right"])
    w, h = slab["size"]
    # Plain white, as the marble set's joints would run through the names; the browser draws the veins with the letters.
    # -r, n and up are right-handed, so the box's faces turn outwards.
    _bevel_box(scene.part(rid, "props"), lambda p: c - r * p[0] + n * p[1] + UP * p[2], (-w / 2, 0, -h / 2),
               (w / 2, SLAB_DEPTH, h / 2), mats["lacquer_white"], 0.008, 2)
    _text_card(scene, rid, slab, SLAB_DEPTH + LETTERING_GAP, LABEL_COLOR, clear=True)


def _framed(scene, rid, ex, name, mats, **tag):
    """Pictures in a frame behind glass, in parts called `name`. Returns the passe-partout's builder."""
    c, n, r = Vector(ex["center"]), Vector(ex["normal"]), Vector(ex["right"])
    w, h = ex["size"]
    m = ex["moulding"]
    place = lambda x, y, d=0.0: c + r * x + UP * y + n * d  # noqa: E731
    frame, mat, glass, light = (scene.part(rid, f"{name}_{part}", **tag) for part in ("frame", "mat", "glass", "light"))

    iw, ih = w / 2 - m, h / 2 - m
    rect = [place(-iw, -ih), place(iw, -ih), place(iw, ih), place(-iw, ih)]
    _sweep(frame, rect, True, _gilt_profile(m), n, mats["gilt"], hint=rect[0] - c)
    glass.face([place(x, y, FRAME["glass"]) for x, y in ((-iw, -ih), (iw, -ih), (iw, ih), (-iw, ih))], mats["glass"], normal=n)

    pp = mats["passe_partout"]
    windows = [p for p in ex["parts"] if not p["inset"]]
    bevel = FRAME["bevel"]
    holes = [(x - pw / 2 - bevel, x + pw / 2 + bevel, y - ph / 2 - bevel, y + ph / 2 + bevel) for x, y, pw, ph in
             (p["rect"] for p in windows)]
    xs = sorted({round(v, SNAP) for v in [-iw, iw] + [hh[i] for hh in holes for i in (0, 1)]})
    ys = sorted({round(v, SNAP) for v in [-ih, ih] + [hh[i] for hh in holes for i in (2, 3)]})
    for xa, xb in zip(xs, xs[1:]):
        for ya, yb in zip(ys, ys[1:]):
            mx, my = (xa + xb) / 2, (ya + yb) / 2
            if not any(h0 < mx < h1 and h2 < my < h3 for h0, h1, h2, h3 in holes):
                mat.face([place(xa, ya, FRAME["mat"]), place(xb, ya, FRAME["mat"]), place(xb, yb, FRAME["mat"]),
                          place(xa, yb, FRAME["mat"])], pp, normal=n)
    for (h0, h1, h2, h3), part in zip(holes, windows):
        x, y, pw, ph = part["rect"]
        outer = [(h0, h2), (h1, h2), (h1, h3), (h0, h3)]
        inner = [(x - pw / 2, y - ph / 2), (x + pw / 2, y - ph / 2), (x + pw / 2, y + ph / 2), (x - pw / 2, y + ph / 2)]
        for k in range(4):
            rim = _edge_points(outer[k], outer[(k + 1) % 4], xs, ys)
            pts = [place(u, v, FRAME["mat"]) for u, v in rim] + [place(*inner[(k + 1) % 4], FRAME["canvas"]),
                                                                place(*inner[k], FRAME["canvas"])]
            mid = place((outer[k][0] + outer[(k + 1) % 4][0]) / 2, (outer[k][1] + outer[(k + 1) % 4][1]) / 2)
            mat.face(pts, pp, normal=(place(x, y) - mid).normalized() + n)
        _canvas(scene, rid, part, place, FRAME["canvas"], blank=ex.get("blank"), **tag)
    for part in ex["parts"]:
        if part["inset"]:
            _inset_card(mat, part, place, n, pp)
            _canvas(scene, rid, part, place, FRAME["canvas"] + FRAME["inset_lift"], **tag)
    _picture_lights(light, ex, place, mats["brass"])
    return mat


def _canvas(scene, rid, part, place, d, blank=False, **tag):
    """The picture's own mesh, named for the browser to find, with 0..1 UVs; the browser prints on a `blank` one."""
    x, y, pw, ph = part["rect"]
    b = scene.part(rid, part["mesh"], **tag)
    b.face([place(x - pw / 2, y - ph / 2, d), place(x + pw / 2, y - ph / 2, d), place(x + pw / 2, y + ph / 2, d),
            place(x - pw / 2, y + ph / 2, d)],
           _text_material(part["mesh"], LABEL_COLOR) if blank else _canvas_material(part["mesh"], part["image"]),
           normal=place(0, 0, 1) - place(0, 0, 0), uvs=[(0, 0), (1, 0), (1, 1), (0, 1)])


def _text_card(scene, rid, card, depth, color, edge=None, clear=False):
    """A card for text the browser prints, its front a mesh of its own with 0..1 UVs; a `clear` one is only letters."""
    c, n, r = Vector(card["center"]), Vector(card["normal"]), Vector(card["right"])
    w, h = card["size"]
    corners = [(-w / 2, -h / 2), (w / 2, -h / 2), (w / 2, h / 2), (-w / 2, h / 2)]
    place = lambda x, y, d: c + r * x + UP * y + n * d  # noqa: E731
    front = scene.part(rid, card["mesh"])
    front.clear = clear
    front.face([place(x, y, depth) for x, y in corners], _text_material(card["mesh"], color), normal=n,
               uvs=[(0, 0), (1, 0), (1, 1), (0, 1)])
    if edge:
        b, mat = edge
        for k in range(4):
            (x0, y0), (x1, y1) = corners[k], corners[(k + 1) % 4]
            b.face([place(x0, y0, 0), place(x1, y1, 0), place(x1, y1, depth), place(x0, y0, depth)], mat,
                   normal=place((x0 + x1) / 2, (y0 + y1) / 2, 0) - c)


def _inset_card(b, part, place, n, mat):
    """The thin mounted card an inset shot sits on, raised off the main shot."""
    x, y, pw, ph = part["rect"]
    e = FRAME["inset_border"]
    d0, d1 = FRAME["canvas"], FRAME["canvas"] + FRAME["inset_lift"]
    outer = [(x - pw / 2 - e, y - ph / 2 - e), (x + pw / 2 + e, y - ph / 2 - e), (x + pw / 2 + e, y + ph / 2 + e),
             (x - pw / 2 - e, y + ph / 2 + e)]
    inner = [(x - pw / 2, y - ph / 2), (x + pw / 2, y - ph / 2), (x + pw / 2, y + ph / 2), (x - pw / 2, y + ph / 2)]
    for k in range(4):
        j = (k + 1) % 4
        b.face([place(*outer[k], d1), place(*outer[j], d1), place(*inner[j], d1), place(*inner[k], d1)], mat, normal=n)
        mid = place((outer[k][0] + outer[j][0]) / 2, (outer[k][1] + outer[j][1]) / 2)
        b.face([place(*outer[k], d0), place(*outer[j], d0), place(*outer[j], d1), place(*outer[k], d1)], mat,
               normal=mid - place(x, y))


def _picture_lights(b, ex, place, brass):
    """Brass bar lights round the plan's light position, one per 2.6 m of width: wall plate, arm and hood."""
    w = ex["size"][0]
    count = max(1, round(w / 2.6))
    lamp = Vector(ex["light"]["from"]) - Vector(ex["center"])
    y, out = lamp.dot(UP), lamp.dot(Vector(ex["normal"]))
    for x in _fixture_offsets(w, count):
        hood = min(1.1, 0.75 * w / count)
        _cuboid(b, lambda p: place(p[0], p[2], p[1]), (x - 0.04, 0.0, y - 0.09), (x + 0.04, 0.015, y + 0.03), brass,
                skip="-y")
        _bar(b, place(x, y - 0.03, 0.015), place(x, y, out - 0.03), place(0, 1) - place(0, 0), 0.016, 0.016, brass)
        axis = [place(x - hood / 2, y, out), place(x + hood / 2, y, out)]
        _sweep(b, axis, False, _circle(0.035, 16), UP, brass, side=1, caps=True)


def _fixture_offsets(w, count):
    """Where each picture light sits along the frame, from its middle."""
    return [(i - (count - 1) / 2) * (w / count) for i in range(count)]


# ---------------------------------------------------------------- props

def _prop(scene, rid, pr, mats, H):
    """One plan prop: procedural furniture, rope barriers or a scanned model."""
    kind = pr["type"]
    props = scene.part(rid, "props")
    if kind == "bench":
        _bench(props, _placer(pr["pos"], pr["rot"]), pr["size"], mats)
    elif kind == "desk":
        _desk(props, _placer(pr["pos"], pr["rot"]), pr["size"], mats)
    elif kind == "plinth":
        _plinth(props, pr, mats[pr["material"]])
    elif kind == "stanchions":
        _stanchions(scene.part(rid, "fittings"), pr["posts"], pr["open"], mats)
    elif kind == "model":
        objs = _import_model(pr, rid)
        if pr["lamp"]:
            _lamp(objs, pr["lamp"])
        if "chandelier" in pr["asset"].lower():
            top = max((o.matrix_world @ Vector(c)).z for o in objs for c in o.bound_box)
            x, y = pr["pos"][0], pr["pos"][1]
            _bar(scene.part(rid, "fittings"), Vector((x, y, top - 0.05)), Vector((x, y, H)), Vector((1, 0, 0)), 0.03, 0.03,
                 mats["brass"])
    else:
        raise ValueError(f"unknown prop type {kind}")


def _lamp(objs, lamp):
    """Warm point lights for a model that is switched on: spread over its bulbs if it has any, else one in its middle."""
    corners = [o.matrix_world @ Vector(c) for o in objs for c in o.bound_box]
    middle = sum(corners, Vector()) / len(corners)
    bulbs = [o.matrix_world @ v.co for o in objs if not o.data.polygons for v in o.data.vertices]
    spots, size = (_spread(bulbs, BULB_LIGHTS), 0.1) if bulbs else ([middle], 0.3)
    ld = bpy.data.lights.new(f"lamp_{objs[0].name}", "POINT")
    ld.energy, ld.color, ld.shadow_soft_size = lamp["power"] / len(spots), lamp["color"], size
    for spot in spots:
        ob = bpy.data.objects.new(ld.name, ld)
        ob.location = spot
        bpy.context.scene.collection.objects.link(ob)


def _spread(points, count):
    """`count` of the points, as far apart as they go: each next one is the farthest from those already taken."""
    taken = [points[0]]
    gaps = [(p - points[0]).length for p in points]
    while len(taken) < count:
        farthest = points[max(range(len(points)), key=gaps.__getitem__)]
        taken.append(farthest)
        gaps = [min(gap, (p - farthest).length) for gap, p in zip(gaps, points)]
    return taken


def _placer(pos, rot):
    """Maps prop-local (x, y, z) to the world: turned `rot` degrees about z, then moved to `pos`."""
    a = math.radians(rot)
    ca, sa = math.cos(a), math.sin(a)
    return lambda p: Vector((pos[0] + p[0] * ca - p[1] * sa, pos[1] + p[0] * sa + p[1] * ca, p[2]))


def _bench(b, place, size, mats):
    """A gallery bench: leather cushion on walnut legs and a stretcher."""
    L, D, Hh = size
    cushion = 0.09
    _bevel_box(b, place, (-L / 2, -D / 2, Hh - cushion), (L / 2, D / 2, Hh), mats["leather"], 0.035, 4)
    for sx in (-1, 1):
        x = sx * (L / 2 - 0.14)
        _bevel_box(b, place, (x - 0.035, -D / 2 + 0.03, 0), (x + 0.035, D / 2 - 0.03, Hh - cushion), mats["walnut"], 0.006, 2)
    _bevel_box(b, place, (-L / 2 + 0.14, -0.04, 0.12), (L / 2 - 0.14, 0.04, 0.2), mats["walnut"], 0.006, 2)


def _desk(b, place, size, mats):
    """The information desk: walnut body with raised panels facing -y, a marble top and a dark kick plinth."""
    L, D, Hh = size
    top = 0.05
    _cuboid(b, place, (-L / 2 + 0.05, -D / 2 + 0.05, 0), (L / 2 - 0.05, D / 2 - 0.05, 0.1), mats["door"], skip="-z")
    _cuboid(b, place, (-L / 2, -D / 2, 0.1), (L / 2, D / 2, Hh - top), mats["walnut"], skip="-z")
    _bevel_box(b, place, (-L / 2 - 0.04, -D / 2 - 0.04, Hh - top), (L / 2 + 0.04, D / 2 + 0.04, Hh), mats["marble"], 0.01, 2)
    panels = 3
    pw = (L - 0.2) / panels
    for i in range(panels):
        x0 = -L / 2 + 0.1 + i * pw + 0.08
        x1 = x0 + pw - 0.16
        rect = [place((x, -D / 2, z)) for x, z in ((x0, 0.25), (x1, 0.25), (x1, Hh - top - 0.15), (x0, Hh - top - 0.15))]
        centre = place(((x0 + x1) / 2, -D / 2, Hh / 2))
        _sweep(b, rect, True, _panel_profile(0.05, 0.018), place((0, -1, 0)) - place((0, 0, 0)), mats["walnut"],
               hint=rect[0] - centre)


def _plinth(b, pr, mat):
    """A stone pedestal with base and cap mouldings."""
    (cx, cy), (w, d, h) = pr["pos"], pr["size"]
    _cuboid(b, Vector, (cx - w / 2, cy - d / 2, 0.0), (cx + w / 2, cy + d / 2, h), mat, skip="-z")
    for z, profile in ((0.0, _skirting_profile(0.18)), (h, _cap_profile(0.08))):
        ring = [Vector((cx - w / 2, cy - d / 2, z)), Vector((cx + w / 2, cy - d / 2, z)), Vector((cx + w / 2, cy + d / 2, z)),
                Vector((cx - w / 2, cy + d / 2, z))]
        _sweep(b, ring, True, profile, UP, mat, hint=(ring[0] + ring[1]) / 2 - Vector((cx, cy, z)))


def _stanchions(b, posts, open_line, mats):
    """Brass posts with a sagging velvet rope from each to the next, round the loop unless `open_line`."""
    hook = 0.88
    for x, y in posts:
        _lathe(b, Vector((x, y, 0)), [(0.16, 0.0), (0.16, 0.02), (0.11, 0.05), (0.024, 0.07), (0.024, 0.9),
                                      (0.04, 0.92), (0.045, 0.95), (0.035, 0.985), (0.0, 1.0)], mats["brass"])
    for (x0, y0), (x1, y1) in zip(posts, posts[1:] + ([] if open_line else posts[:1])):
        p, q = Vector((x0, y0, hook)), Vector((x1, y1, hook))
        span = (q - p).length
        dirn = (q - p).normalized()
        a, b_ = p + dirn * 0.04, q - dirn * 0.04
        path = [a.lerp(b_, t) - UP * (0.14 * 4 * t * (1 - t)) for t in (i / 16 for i in range(17))]
        if span > 0.2:
            _sweep(b, path, False, _circle(0.022, 10), UP, mats["velvet"], side=1)


def _entrance_panel(b, panel, accent_m, trim_m):
    """The free-standing wall a little way into a wing: the season's paint with a stone base and a cap."""
    (cx, cy), (w, d), h = panel["center"], panel["size"], panel["height"]
    lo, hi = (cx - w / 2, cy - d / 2, 0.0), (cx + w / 2, cy + d / 2, h)
    _cuboid(b, Vector, lo, hi, accent_m, skip="-z")
    ring = [Vector((lo[0], lo[1], 0)), Vector((hi[0], lo[1], 0)), Vector((hi[0], hi[1], 0)), Vector((lo[0], hi[1], 0))]
    _sweep(b, ring, True, _skirting_profile(0.22), UP, trim_m, hint=(ring[0] + ring[1]) / 2 - Vector((cx, cy, 0)))
    top = [p + UP * h for p in ring]
    _sweep(b, top, True, _cap_profile(0.1), UP, trim_m, hint=(top[0] + top[1]) / 2 - Vector((cx, cy, h)))


def _floor_plinth(b, fittings, piece, mats):
    """A low stone dais for a centrepiece, with a brass band."""
    (cx, cy), (w, d), h = piece["center"], piece["size"], piece["height"]
    _bevel_box(b, Vector, (cx - w / 2, cy - d / 2, 0.0), (cx + w / 2, cy + d / 2, h), mats["marble"], 0.02, 3)
    ring = [Vector((cx - w / 2, cy - d / 2, h - 0.07)), Vector((cx + w / 2, cy - d / 2, h - 0.07)),
            Vector((cx + w / 2, cy + d / 2, h - 0.07)), Vector((cx - w / 2, cy + d / 2, h - 0.07))]
    _sweep(fittings, ring, True, [(0.0, 0.0), (0.006, 0.0), (0.006, 0.03), (0.0, 0.03)], UP, mats["brass"],
           hint=(ring[0] + ring[1]) / 2 - Vector((cx, cy, h)))


def _floor_grilles(b, room, frames, style, mats):
    """Heating grilles let into the floor along the walls: one per hall bay, in the stone border; every few metres in a
    wing. None in front of an opening or a plinth."""
    for side in SIDES:
        fr = frames[side]
        L = fr[3]
        if style["pilaster"]["fill"]:
            pos = _pilaster_positions(room, side, L, style)
            spots = [(a + b_) / 2 for a, b_ in zip(pos, pos[1:])]
        else:
            n = int((L - 2) // GRILLE["spacing"])
            spots = [(i - (n - 1) / 2) * GRILLE["spacing"] for i in range(n)]
        clear = GRILLE["length"] / 2 + 0.6
        ops = [(o["offset"] - o["width"] / 2 - clear, o["offset"] + o["width"] / 2 + clear)
               for o in room["openings"] if o["wall"] == side]
        off = style["border"] / 2 if style["border"] else GRILLE["off_wall"]
        ops += _plinths_along(room, fr, off + GRILLE["width"] / 2, clear)
        for s in spots:
            if not any(a < s < b_ for a, b_ in ops):
                _grille(b, lambda p, s=s, fr=fr, off=off: _wp(fr, s + p[0], p[2], off + p[1]), mats)


def _plinths_along(room, fr, reach, clear):
    """The (from, to) stretches along a wall taken by the room's plinths that stand within `reach` of it, `clear` wider
    each side."""
    c, t, n, _ = fr
    out = []
    for pr in room["props"]:
        if pr["type"] != "plinth":
            continue
        (x, y), (w, d, _) = pr["pos"], pr["size"]
        p = Vector((x, y, 0)) - c
        if p.dot(n) - (abs(n.x) * w + abs(n.y) * d) / 2 < reach:
            half = (abs(t.x) * w + abs(t.y) * d) / 2
            out.append((p.dot(t) - half - clear, p.dot(t) + half + clear))
    return out


def _grille(b, place, mats):
    """A bronze frame round dark slots under bronze bars, `place` mapping (along, out, up) from its middle."""
    g = GRILLE
    hl, hw, f, top = g["length"] / 2, g["width"] / 2, g["frame"], g["rise"]
    bronze = mats["bronze"]
    for lo, hi in (((-hl, -hw, 0), (hl, -hw + f, top)), ((-hl, hw - f, 0), (hl, hw, top)),
                   ((-hl, -hw + f, 0), (-hl + f, hw - f, top)), ((hl - f, -hw + f, 0), (hl, hw - f, top))):
        _cuboid(b, place, lo, hi, bronze, skip="-z")
    slot = top * 0.4
    b.face([place((x, y, slot)) for x, y in ((-hl + f, -hw + f), (hl - f, -hw + f), (hl - f, hw - f), (-hl + f, hw - f))],
           mats["grille_void"], normal=UP)
    count = int((2 * (hl - f)) // g["pitch"])
    for i in range(count):
        x = -hl + f + g["pitch"] * (i + 0.5)
        _cuboid(b, place, (x - g["slat"] / 2, -hw + f, slot), (x + g["slat"] / 2, hw - f, top), bronze, skip="-z")


def _lettering(b, fr, s, z, text, width, mat):
    """Raised capitals centred on a wall at (s, z), at most `width` wide, in Blender's bundled Inter."""
    cu = bpy.data.curves.new("lettering", "FONT")
    cu.body = text
    font = bpy.utils.system_resource("DATAFILES", path="fonts/Inter.woff2")
    cu.font = bpy.data.fonts.load(font if font and os.path.exists(font) else "<builtin>", check_existing=True)
    cu.space_character = LETTERING["spacing"]
    # Inter comes in its regular weight; an outline offset thickens the strokes so they carry across the hall.
    cu.offset = LETTERING["bold"]
    cu.extrude = LETTERING["depth"] / 2
    ob = bpy.data.objects.new("lettering", cu)
    bpy.context.scene.collection.objects.link(ob)
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(ob)
    bpy.data.curves.remove(cu)
    xs, ys = [v.co.x for v in me.vertices], [v.co.y for v in me.vertices]
    k = min(LETTERING["height"] / (max(ys) - min(ys)), width / (max(xs) - min(xs)))
    cx, cy = (max(xs) + min(xs)) / 2, (max(ys) + min(ys)) / 2
    _, t, n, _ = fr
    group = next(_weld_groups)
    for p in me.polygons:
        pts = [_wp(fr, s + (me.vertices[i].co.x - cx) * k, z + (me.vertices[i].co.y - cy) * k,
                   me.vertices[i].co.z + LETTERING["depth"] / 2) for i in p.vertices]
        b.face(pts, mat, normal=t * p.normal.x + UP * p.normal.y + n * p.normal.z, group=group)
    bpy.data.meshes.remove(me)


def _import_model(pr, rid):
    """Imports a model's glTF and stands it with its bounds' bottom centre at `pos`, turned and scaled."""
    path = os.path.join(ARGS.assets, "models", pr["asset"], f"{pr['asset']}.gltf")
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    objs = [o for o in bpy.data.objects if o not in before and o.type == "MESH"]
    corners = [o.matrix_world @ Vector(c) for o in objs for c in o.bound_box]
    lo = Vector([min(c[i] for c in corners) for i in range(3)])
    hi = Vector([max(c[i] for c in corners) for i in range(3)])
    anchor = Vector(((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, lo.z))
    m = (Matrix.Translation(Vector(pr["pos"])) @ Matrix.Rotation(math.radians(pr["rot"]), 4, "Z")
         @ Matrix.Scale(pr["scale"], 4) @ Matrix.Translation(-anchor))
    for o in objs:
        o.matrix_world = m @ o.matrix_world
        o["room"], o["model"], o["bake"] = rid, pr["asset"], False
    return objs


# ---------------------------------------------------------------- geometry helpers

def _cuboid(b, place, lo, hi, mat, skip=()):
    """A box between lo and hi in local coordinates mapped by `place`, leaving out the faces named in `skip`."""
    (x0, y0, z0), (x1, y1, z1) = lo, hi
    quads = {
        "-x": [(x0, y0, z0), (x0, y1, z0), (x0, y1, z1), (x0, y0, z1)],
        "+x": [(x1, y0, z0), (x1, y1, z0), (x1, y1, z1), (x1, y0, z1)],
        "-y": [(x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1)],
        "+y": [(x0, y1, z0), (x1, y1, z0), (x1, y1, z1), (x0, y1, z1)],
        "-z": [(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0)],
        "+z": [(x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)],
    }
    centre = place(((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2))
    for key, quad in quads.items():
        if key in skip:
            continue
        pts = [place(p) for p in quad]
        b.face(pts, mat, normal=sum(pts, Vector()) / 4 - centre)


def _box(b, lo, hi, mat):
    """An axis-aligned box."""
    _cuboid(b, Vector, lo, hi, mat)


def _bevel_box(b, place, lo, hi, mat, width, segs):
    """A box with rounded edges, mapped by `place`."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co = Vector([lo[i] + (v.co[i] + 0.5) * (hi[i] - lo[i]) for i in range(3)])
    bmesh.ops.bevel(bm, geom=list(bm.edges) + list(bm.verts), offset=width, segments=segs, profile=0.5, affect="EDGES")
    for v in bm.verts:
        v.co = Vector(place(v.co))
    bm.normal_update()
    group = next(_weld_groups)
    for f in bm.faces:
        b.face([v.co.copy() for v in f.verts], mat, normal=f.normal, group=group)
    bm.free()


def _bar(b, p, q, up, w, d, mat):
    """A rectangular bar from p to q, `w` wide across and `d` deep along `up`."""
    along = (q - p).normalized()
    up = (up - along * up.dot(along)).normalized()
    side = along.cross(up)
    group = next(_weld_groups)
    corners = [side * sx * w / 2 + up * sy * d / 2 for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    for k in range(4):
        c0, c1 = corners[k], corners[(k + 1) % 4]
        b.face([p + c0, p + c1, q + c1, q + c0], mat, normal=(c0 + c1), group=group)


def _lathe(b, base, profile, mat, segs=20):
    """Revolves an (r, z) profile, ordered from the bottom outward and up, round a vertical axis at `base`."""
    group = next(_weld_groups)
    for i in range(segs):
        a0, a1 = 2 * math.pi * i / segs, 2 * math.pi * (i + 1) / segs
        d0, d1 = Vector((math.cos(a0), math.sin(a0), 0)), Vector((math.cos(a1), math.sin(a1), 0))
        dm = (d0 + d1).normalized()
        for (r0, z0), (r1, z1) in zip(profile, profile[1:]):
            pts = [base + d0 * r0 + UP * z0, base + d1 * r0 + UP * z0, base + d1 * r1 + UP * z1, base + d0 * r1 + UP * z1]
            b.face(pts, mat, normal=dm * (z1 - z0) - UP * (r1 - r0), group=group)


def _sweep(b, path, closed, profile, up, mat, side=None, hint=None, caps=False):
    """Sweeps a 2D profile (u along the path normal, v along `up`) with mitred joints.
    Profiles are ordered with the exposed side on the right."""
    path = [Vector(p) for p in path]
    n = len(path)
    nseg = n if closed else n - 1
    dirs = [(path[(i + 1) % n] - path[i]).normalized() for i in range(nseg)]
    seg_n = [up.cross(d).normalized() for d in dirs]
    if side is None:
        side = 1 if seg_n[0].dot(hint) > 0 else -1
    seg_n = [v * side for v in seg_n]
    miters = []
    for i in range(n):
        a = seg_n[i - 1] if (closed or i > 0) else seg_n[0]
        c = seg_n[i] if i < nseg else seg_n[-1]
        miters.append((a + c) / (1 + a.dot(c)))
    rings = [[path[i] + miters[i] * u + up * v for u, v in profile] for i in range(n)]
    # Each straight run (split at sharp turns) is its own weld group and lightmap island: a strip unrolled with
    # every profile line at its own length along the run, and the profile's arc length across it.
    group, groups = next(_weld_groups), []
    for i in range(nseg):
        if i > 0 and dirs[i - 1].dot(dirs[i]) < math.cos(math.radians(30)):
            group = next(_weld_groups)
        groups.append(group)
    if closed and nseg > 1 and groups[-1] == groups[0]:
        groups[-1] = next(_weld_groups)
    across = [0.0]
    for (u0, v0), (u1, v1) in zip(profile, profile[1:]):
        across.append(across[-1] + math.hypot(u1 - u0, v1 - v0))
    along = [0.0] * len(profile)
    for i in range(nseg):
        j = (i + 1) % n
        if i > 0 and groups[i] != groups[i - 1]:
            along = [0.0] * len(profile)
        ahead = [along[k] + (rings[j][k] - rings[i][k]).length for k in range(len(profile))]
        for k in range(len(profile) - 1):
            (u0, v0), (u1, v1) = profile[k], profile[k + 1]
            want = seg_n[i] * (v1 - v0) + up * -(u1 - u0)
            b.face([rings[i][k], rings[j][k], rings[j][k + 1], rings[i][k + 1]], mat, normal=want, group=groups[i],
                   lm_uvs=[(along[k], across[k]), (ahead[k], across[k]), (ahead[k + 1], across[k + 1]),
                           (along[k + 1], across[k + 1])])
        along = ahead
    if caps and not closed:
        flat = [(u, v) for u, v in profile]
        b.face(rings[0], mat, normal=-dirs[0], group=groups[0], lm_uvs=flat)
        b.face(rings[-1], mat, normal=dirs[-1], group=groups[-1], lm_uvs=flat)


def _newell(pts):
    """A polygon's area-weighted normal."""
    n = Vector((0, 0, 0))
    for i, p in enumerate(pts):
        q = pts[(i + 1) % len(pts)]
        n += Vector(((p.y - q.y) * (p.z + q.z), (p.z - q.z) * (p.x + q.x), (p.x - q.x) * (p.y + q.y)))
    return n


def _snap(p):
    """A point rounded to the shared vertex grid."""
    return (round(p[0], SNAP), round(p[1], SNAP), round(p[2], SNAP))


# ---------------------------------------------------------------- profiles (u out from the wall or path, v up)

def _arc(c, r, a0, a1, segs):
    """Points on a circular arc from a0 to a1 degrees."""
    return [(c[0] + r * math.cos(math.radians(a0 + (a1 - a0) * i / segs)),
             c[1] + r * math.sin(math.radians(a0 + (a1 - a0) * i / segs))) for i in range(segs + 1)]


def _circle(r, segs):
    """A closed counter-clockwise circle, for tubes."""
    return [(r * math.cos(2 * math.pi * i / segs), r * math.sin(2 * math.pi * i / segs)) for i in range(segs + 1)]


def _skirting_profile(h):
    """A skirting board with a rounded top bead."""
    k = h / 0.24
    pts = [(0.02, 0.0), (0.02, 0.17 * k)] + _arc((0.008, 0.17 * k), 0.012, 0, 90, 6)
    pts += [(0.006, 0.182 * k), (0.006, 0.222 * k)] + _arc((0.0, 0.222 * k), 0.006, 0, 90, 4)
    return _dedupe(pts)


def _rail_profile(h, d):
    """A dado rail: chamfered foot, round nose, small top fillet."""
    r = h * 0.3
    pts = [(0.0, 0.0), (d - r - 0.012, 0.0), (d - r, 0.01)] + _arc((d - r, h * 0.45), r, -90, 90, 8)
    pts += [(d - r - 0.01, h * 0.45 + r), (d - r - 0.01, h), (0.0, h)]
    return _dedupe(pts)


def _string_profile(h, d):
    """A string course: fascia, bead and an ogee crown with a sloping top."""
    pts = [(0.0, 0.0), (d * 0.45, 0.0), (d * 0.45, h * 0.35)] + _arc((d * 0.45, h * 0.42), h * 0.07, -90, 90, 6)
    pts += _arc((d * 0.45, h * 0.49 + h * 0.25), h * 0.25, -90, 0, 8)
    pts += [(d, h * 0.74), (d, h * 0.9), (d * 0.7, h), (0.0, h)]
    return _dedupe(pts)


def _cornice_profile(D):
    """A deep cornice from the wall up to the ceiling, `D` deep and high."""
    h = D
    pts = [(0.0, -h), (0.014, -h), (0.014, -h + 0.025)]
    pts += _arc((0.014, -h + 0.04), 0.015, -90, 90, 8)
    pts += _arc((D - 0.08, -h + 0.06), D - 0.11, 180, 90, 16)
    pts += [(D - 0.045, -0.05), (D - 0.045, -0.03), (D, -0.03), (D, 0.0)]
    return _dedupe(pts)


def _cap_profile(D):
    """A cornice closed over the top, to crown a free-standing block."""
    return _cornice_profile(D) + [(0.0, 0.0)]


def _architrave_profile(W):
    """An arch architrave, `W` wide, stepped and beaded."""
    k = W / 0.16
    pts = [(W, 0.0), (W, 0.03 * k)] + _arc((W - 0.012 * k, 0.03 * k), 0.012 * k, 0, 90, 5)
    pts += [(0.11 * k, 0.042 * k), (0.1 * k, 0.033 * k), (0.05 * k, 0.033 * k), (0.04 * k, 0.028 * k), (0.012 * k, 0.028 * k)]
    pts += _arc((0.012 * k, 0.016 * k), 0.012 * k, 90, 180, 4) + [(0.0, 0.0)]
    return _dedupe(pts)


def _panel_profile(w, proj):
    """A bolection panel moulding, outer edge first."""
    pts = [(w, 0.0), (w, proj * 0.3)] + _arc((w - proj * 0.7, proj * 0.3), proj * 0.7, 0, 90, 5)
    pts += [(w * 0.45, proj)] + _arc((w * 0.45, proj * 0.45), proj * 0.55, 90, 180, 5)
    pts += [(w * 0.45 - proj * 0.55, proj * 0.2), (0.0, 0.0)]
    return _dedupe(pts)


def _gilt_profile(m):
    """A gilt picture-frame moulding `m` wide, outer edge first, ending at the passe-partout."""
    k = m / 0.162
    pts = [(0.16, 0.0), (0.16, 0.05)] + _arc((0.14, 0.05), 0.02, 0, 90, 6)
    pts += [(0.12, 0.072)] + _arc((0.10, 0.075), 0.02, 0, -90, 6)
    pts += _arc((0.07, 0.055), 0.015, 0, 180, 8)
    pts += [(0.04, 0.048), (0.02, 0.036)] + _arc((0.008, 0.026), 0.01, 60, 180, 4)
    pts += [(-0.002, 0.018), (-0.002, FRAME["mat"] / k)]
    return _dedupe([((u + 0.002) * k, v * k if v > FRAME["mat"] / k else FRAME["mat"]) for u, v in pts])


def _pilaster_base_profile():
    """A pilaster base: square plinth, torus and a cavetto up into the shaft."""
    pts = [(0.0, 0.0), (0.1, 0.0), (0.1, 0.2), (0.075, 0.2)] + _arc((0.075, 0.24), 0.04, -90, 90, 8)
    pts += [(0.03, 0.28)] + _arc((0.03, 0.36), 0.03, -90, -180, 4)
    return _dedupe(pts + [(0.0, PILASTER["base"])])


def _capital_profile(h):
    """A Tuscan capital: astragal, neck, echinus and abacus, `h` high."""
    pts = [(0.0, 0.0), (0.018, 0.0)] + _arc((0.018, 0.018), 0.018, -90, 90, 6)
    pts += [(0.005, 0.036), (0.005, h * 0.45)] + _arc((0.005, h * 0.72), h * 0.27, -90, 0, 8)
    w = 0.005 + h * 0.27
    return _dedupe(pts + [(w + 0.02, h * 0.72), (w + 0.02, h), (0.0, h)])


def _dedupe(pts):
    """Drops consecutive duplicate points."""
    out = []
    for p in pts:
        if not out or abs(out[-1][0] - p[0]) + abs(out[-1][1] - p[1]) > 1e-6:
            out.append(p)
    return out


# ---------------------------------------------------------------- lights

def _build_lights(plan, assets):
    """The sky with a lamp for its sun, portals to it, and the picture lights. Returns the sky's float pixels."""
    sky = _sky_pixels(plan, assets)
    h, w, _ = sky.shape
    img = bpy.data.images.new("sky", w, h, float_buffer=True, alpha=False)
    img.colorspace_settings.name = "Linear Rec.709"
    img.pixels.foreach_set(np.dstack([sky, np.ones((h, w), np.float32)]).ravel())
    world = bpy.data.worlds.new("sky")
    bpy.context.scene.world = world
    nt = world.node_tree
    env = nt.nodes.new("ShaderNodeTexEnvironment")
    env.image = img
    bg = nt.nodes["Background"]
    bg.inputs["Strength"].default_value = plan["sky"]["strength"]
    nt.links.new(env.outputs["Color"], bg.inputs["Color"])

    for room in plan["rooms"]:
        for i, sk in enumerate(room["skylights"]):
            if sk["frosted"]:
                continue
            _portal(f"{room['id']}_portal{i}", sk["center"], sk["size"], room["height"] + sk["well"] - 0.01)
        if room["pyramid"]:
            base = room["pyramid"]["base"]
            top = _ceiling_plane(room) + _style(room)["curb"]
            _portal(f"{room['id']}_pyramid", room["pyramid"]["center"], (base, base), top - 0.01)

    sun = plan["sun"]
    ld = bpy.data.lights.new("sun", "SUN")
    ld.energy, ld.angle, ld.color = sun["strength"], math.radians(sun["angle"]), sun["color"]
    ob = bpy.data.objects.new("sun", ld)
    ob.rotation_euler = Vector(sun["direction"]).to_track_quat("Z", "Y").to_euler()
    bpy.context.scene.collection.objects.link(ob)

    for room in plan["rooms"]:
        for ex in room["exhibits"] + room["portraits"]:
            _picture_lamps(ex)
            _wash(ex)
        if room["slab"]:
            _wash(room["slab"])
    return sky


def _picture_lamps(ex):
    """The lamps in a frame's picture lights."""
    lt = ex["light"]
    r, w = Vector(ex["right"]), ex["size"][0]
    count = max(1, round(w / 2.6))
    for x in _fixture_offsets(w, count):
        ld = bpy.data.lights.new("picture", "AREA")
        ld.shape, ld.size, ld.size_y = "RECTANGLE", min(1.1, 0.75 * w / count), 0.03
        ld.energy, ld.color, ld.spread = lt["power"] / count, lt["color"], math.radians(100)
        ob = bpy.data.objects.new(ld.name, ld)
        pos = Vector(lt["from"]) + r * x - UP * 0.04
        ob.location = pos
        ob.rotation_euler = (Vector(lt["target"]) + r * x - pos).to_track_quat("-Z", "Y").to_euler()
        ob.visible_camera = False
        bpy.context.scene.collection.objects.link(ob)


def _wash(ex):
    """A spot that lights a rectangle on a wall evenly, with a little spill around it, like a framing projector."""
    wash = ex["wash"]
    c, n, r = Vector(ex["center"]), Vector(ex["normal"]), Vector(ex["right"])
    at = Vector(wash["from"])
    (w, h), edge, fade, spill = (wash[key] for key in ("size", "edge", "fade", "spill"))
    out = (at - c).dot(n)
    reach = (c - at).length
    aim = (c - at).normalized()
    corners = [c + r * sx * (w / 2 + fade) + UP * sz * (h / 2 + fade) - at for sx in (-1, 1) for sz in (-1, 1)]

    ld = bpy.data.lights.new("wash", "SPOT")
    ld.color, ld.shadow_soft_size, ld.spot_blend = wash["color"], WASH_RADIUS, 0
    ld.spot_size = 2 * max(aim.angle(corner) for corner in corners)
    # A spot of P watts gives a white wall P cos / (4 pi^2 d^2); the nodes even out the rest over the wall.
    ld.energy = wash["light"] * 4 * math.pi ** 2 * reach ** 3 / out

    ld.use_nodes = True
    nt = ld.node_tree
    geo = nt.nodes.new("ShaderNodeNewGeometry")

    def vector(op, a, b):
        node = nt.nodes.new("ShaderNodeVectorMath")
        node.operation = op
        for socket, value in zip(node.inputs, (a, b)):
            if isinstance(value, Vector):
                socket.default_value = value
            else:
                nt.links.new(value, socket)
        return node.outputs["Value" if op == "DOT_PRODUCT" else "Vector"]

    def math_(op, a, b=0.0):
        node = nt.nodes.new("ShaderNodeMath")
        node.operation = op
        for socket, value in zip(node.inputs, (a, b)):
            if isinstance(value, (int, float)):
                socket.default_value = value
            else:
                nt.links.new(value, socket)
        return node.outputs["Value"]

    def inside(value, start, stop):
        """1 up to `start` from the middle, easing to 0 at `stop`."""
        node = nt.nodes.new("ShaderNodeMapRange")
        node.interpolation_type = "SMOOTHSTEP"
        nt.links.new(math_("ABSOLUTE", value), node.inputs["Value"])
        for name, bound in (("From Min", start), ("From Max", stop), ("To Min", 1), ("To Max", 0)):
            node.inputs[name].default_value = bound
        return node.outputs["Result"]

    # The ray from the lamp meets the wall `length` metres on.
    ray = geo.outputs["Incoming"]
    length = math_("DIVIDE", out, vector("DOT_PRODUCT", ray, -n))
    across = math_("ADD", math_("MULTIPLY", length, vector("DOT_PRODUCT", ray, r)), (at - c).dot(r))
    up = math_("ADD", math_("MULTIPLY", length, vector("DOT_PRODUCT", ray, UP)), (at - c).dot(UP))
    even = math_("POWER", math_("DIVIDE", length, reach), 3)
    beam = math_("MULTIPLY", inside(across, w / 2 - edge, w / 2), inside(up, h / 2 - edge, h / 2))
    pool = math_("MULTIPLY", inside(across, w / 2, w / 2 + fade), inside(up, h / 2, h / 2 + fade))
    strength = math_("MULTIPLY", even, math_("ADD", math_("MULTIPLY", beam, 1 - spill), math_("MULTIPLY", pool, spill)))
    nt.links.new(strength, nt.nodes["Emission"].inputs["Strength"])

    ob = bpy.data.objects.new(ld.name, ld)
    ob.location, ob.rotation_euler = at, aim.to_track_quat("-Z", "Y").to_euler()
    ob.visible_camera = ob.visible_glossy = False
    bpy.context.scene.collection.objects.link(ob)


def _portal(name, center, size, z):
    """A Cycles sky portal facing down into a room."""
    pd = bpy.data.lights.new(name, "AREA")
    pd.shape, pd.size, pd.size_y = "RECTANGLE", size[0], size[1]
    pd.cycles.is_portal = True
    ob = bpy.data.objects.new(name, pd)
    ob.location = (center[0], center[1], z)
    bpy.context.scene.collection.objects.link(ob)


def _sky_pixels(plan, assets):
    """The HDRI with its sun disc clipped, turned so the sun's glow sits where the plan's sun is."""
    hdri = plan["sky"]["hdri"]
    img = bpy.data.images.load(os.path.join(assets, "hdris", hdri, f"{hdri}.hdr"))
    w, h = img.size
    px = np.empty(w * h * 4, np.float32)
    img.pixels.foreach_get(px)
    rgb = px.reshape(h, w, 4)[..., :3].copy()
    lum = rgb @ LUMA
    row, col = np.unravel_index(np.argmax(lum), lum.shape)
    rgb *= np.minimum(1.0, SUN_CLIP / np.maximum(lum, 1e-6))[..., None]
    x, y, _ = plan["sun"]["direction"]
    # Blender's equirect: u = 0.5 - atan2(y, x) / 2pi.
    want = (0.5 - math.atan2(y, x) / (2 * math.pi)) % 1.0
    shift = round(want * w - (col + 0.5))
    print(f"sky: sun at {math.degrees((row + 0.5) / h * math.pi - math.pi / 2):.1f} deg up, turned {360 * shift / w:.1f} deg")
    bpy.data.images.remove(img)
    return np.roll(rgb, shift, axis=1)


def _save_sky(sky, plan, path):
    """Writes the sky as the renders' camera sees it: scaled by strength, exposed and AgX tone-mapped."""
    h, w, _ = sky.shape
    img = bpy.data.images.new("sky_out", w, h, float_buffer=True, alpha=False)
    img.colorspace_settings.name = "Linear Rec.709"
    img.pixels.foreach_set(np.dstack([sky * plan["sky"]["strength"], np.ones((h, w), np.float32)]).ravel())
    sc = bpy.context.scene
    sc.view_settings.view_transform = "AgX"
    sc.view_settings.exposure = plan["exposure"]
    s = sc.render.image_settings
    s.file_format, s.color_depth = "PNG", "8"
    img.save_render(path, scene=sc)


# ---------------------------------------------------------------- bake

def _atlases(baked):
    """The objects of each (room, atlas) to bake, for the rooms being baked."""
    out = {}
    for o in bpy.data.objects:
        if o.type == "MESH" and o.get("bake") and o.get("room") in baked:
            out.setdefault((o["room"], o["lightmap"]), []).append(o)
    return dict(sorted(out.items()))


def _lightmap_uvs(objs, size):
    """Packs the objects' 'Lightmap' UVs into one atlas: smart-projects the faces the builder didn't unroll, brings the
    unrolled strips to the same density, then packs every island. Returns texel size and coverage."""
    for o in objs:
        o.data.uv_layers.active = o.data.uv_layers["Lightmap"]
    _select(objs)
    ts = bpy.context.scene.tool_settings
    ts.use_uv_select_sync = True
    ts.mesh_select_mode = (False, False, True)
    bpy.ops.object.mode_set(mode="EDIT")
    for o in objs:
        bm = bmesh.from_edit_mesh(o.data)
        bm.select_mode = {"FACE"}
        flag = bm.faces.layers.int[UNROLLED]
        for f in bm.faces:
            f.select_set(not f[flag])
        bm.select_flush_mode()
        bmesh.update_edit_mesh(o.data)
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.0, area_weight=0.0, correct_aspect=True,
                             scale_to_bounds=False)
    bpy.ops.uv.average_islands_scale()
    bpy.ops.object.mode_set(mode="OBJECT")
    smart = _uv_density(objs, unrolled=False)
    scale = math.sqrt(smart[1] / smart[0]) if smart[0] else 1.0
    for o in objs:
        me = o.data
        unrolled = np.zeros(len(me.polygons), np.int32)
        me.attributes[UNROLLED].data.foreach_get("value", unrolled)
        uv = np.empty(len(me.loops) * 2, np.float32)
        me.uv_layers["Lightmap"].data.foreach_get("uv", uv)
        loops = np.zeros(len(me.loops), bool)
        for p in me.polygons:
            if unrolled[p.index]:
                loops[p.loop_start:p.loop_start + p.loop_total] = True
        uv = uv.reshape(-1, 2)
        uv[loops] *= scale
        if o.name.endswith("__label"):
            uv *= LABEL_DENSITY
        me.uv_layers["Lightmap"].data.foreach_set("uv", uv.ravel())
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.pack_islands(rotate=True, margin_method="FRACTION", margin=ARGS.pack_margin / size, shape_method="CONCAVE")
    bpy.ops.object.mode_set(mode="OBJECT")
    for o in objs:
        o.data.uv_layers.active = o.data.uv_layers["UVMap"]
        o.data.uv_layers["UVMap"].active_render = True
    area3d, uv_area = _uv_density(objs)
    texel = math.sqrt(area3d / (uv_area * size * size))
    print(f"atlas {objs[0]['room']}/{objs[0]['lightmap']}: {len(objs)} objects, {area3d:.0f} m2, coverage {uv_area:.2f}, "
          f"texel {texel * 100:.2f} cm")
    return {"areaM2": round(area3d, 1), "coverage": round(uv_area, 3), "texelCm": round(texel * 100, 2)}


def _uv_density(objs, unrolled=None):
    """Total 3D area and lightmap UV area of the objects' faces; only the (not) unrolled ones if asked."""
    area3d = uv_area = 0.0
    for o in objs:
        me = o.data
        flags = np.zeros(len(me.polygons), np.int32)
        me.attributes[UNROLLED].data.foreach_get("value", flags)
        lm = me.uv_layers["Lightmap"].data
        for p in me.polygons:
            if unrolled is not None and bool(flags[p.index]) != unrolled:
                continue
            area3d += p.area
            uvs = [lm[li].uv for li in p.loop_indices]
            uv_area += abs(sum(uvs[i].x * uvs[i - 1].y - uvs[i - 1].x * uvs[i].y for i in range(len(uvs)))) / 2
    return area3d, uv_area


def _setup_cycles(samples, clamp):
    """Cycles on the Metal GPU with the spike's bake settings."""
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "METAL"
    prefs.get_devices()
    for d in prefs.devices:
        d.use = d.type == "METAL"
    cy = sc.cycles
    cy.device = "GPU"
    cy.samples = samples
    cy.max_bounces, cy.diffuse_bounces, cy.glossy_bounces, cy.transparent_max_bounces = 10, 6, 4, 16
    cy.sample_clamp_indirect = clamp
    cy.blur_glossy = 1.0
    cy.caustics_reflective = cy.caustics_refractive = False


def _bake(objs, size, denoiser, exr_path):
    """Bakes diffuse direct + indirect light into a float atlas and denoises it with a normal guide."""
    img = bpy.data.images.new("lightmap", size, size, float_buffer=True, alpha=False)
    img.colorspace_settings.name = "Linear Rec.709"
    _set_bake_target(objs, img)
    _select(objs)
    t = time.time()
    bpy.ops.object.bake(type="DIFFUSE", pass_filter={"DIRECT", "INDIRECT"}, margin=ARGS.pack_margin, margin_type="EXTEND",
                        uv_layer="Lightmap", use_clear=True, target="IMAGE_TEXTURES")
    print(f"bake: {time.time() - t:.1f}s")
    nimg = bpy.data.images.new("lightmap_normal", size, size, float_buffer=True, alpha=False)
    nimg.colorspace_settings.name = "Non-Color"
    _set_bake_target(objs, nimg)
    samples = bpy.context.scene.cycles.samples
    bpy.context.scene.cycles.samples = 1
    bpy.ops.object.bake(type="NORMAL", normal_space="OBJECT", margin=ARGS.pack_margin, margin_type="EXTEND",
                        uv_layer="Lightmap", use_clear=True, target="IMAGE_TEXTURES")
    bpy.context.scene.cycles.samples = samples
    px = np.empty(size * size * 4, dtype=np.float32)
    nimg.pixels.foreach_get(px)
    px = px.reshape(-1, 4)
    px[:, :3] = px[:, :3] * 2 - 1
    nimg.pixels.foreach_set(px.ravel())
    rgb = denoiser.run(img, nimg, exr_path)
    bpy.data.images.remove(img)
    bpy.data.images.remove(nimg)
    return rgb


def _set_bake_target(objs, img):
    """Points every material of the objects at `img` through an active image node."""
    for o in objs:
        for slot in o.material_slots:
            nt = slot.material.node_tree
            node = nt.nodes.get("LM_TARGET") or nt.nodes.new("ShaderNodeTexImage")
            node.name, node.image = "LM_TARGET", img
            nt.nodes.active = node


def _strip_bake_targets():
    """Removes the bake image nodes so they don't export."""
    for m in bpy.data.materials:
        if m.node_tree and "LM_TARGET" in m.node_tree.nodes:
            m.node_tree.nodes.remove(m.node_tree.nodes["LM_TARGET"])


def _select(objs):
    """Selects exactly these objects."""
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]


class Denoiser:
    """OIDN over a baked atlas, through a throwaway compositor scene."""

    def __init__(self):
        self.scene = sc = bpy.data.scenes.new("denoise")
        sc.render.engine = "BLENDER_WORKBENCH"
        sc.render.resolution_percentage = 100
        sc.camera = bpy.data.objects.new("denoise_cam", bpy.data.cameras.new("denoise_cam"))
        sc.collection.objects.link(sc.camera)
        tree = bpy.data.node_groups.new("denoise", "CompositorNodeTree")
        sc.compositing_node_group = tree
        self.src = tree.nodes.new("CompositorNodeImage")
        self.normal = tree.nodes.new("CompositorNodeImage")
        dn = tree.nodes.new("CompositorNodeDenoise")
        for inp in dn.inputs:
            if inp.name == "HDR":
                inp.default_value = True
        out = tree.nodes.new("NodeGroupOutput")
        tree.interface.new_socket("Image", in_out="OUTPUT", socket_type="NodeSocketColor")
        tree.links.new(self.src.outputs["Image"], dn.inputs["Image"])
        tree.links.new(self.normal.outputs["Image"], dn.inputs["Normal"])
        tree.links.new(dn.outputs["Image"], out.inputs[0])
        sc.view_settings.view_transform = "Standard"
        s = sc.render.image_settings
        s.file_format, s.color_depth, s.exr_codec = "OPEN_EXR", "16", "ZIP"

    def run(self, img, nimg, path):
        """Denoises `img` guided by the normals in `nimg`, saves it as EXR and returns its RGB pixels."""
        w, h = img.size
        self.scene.render.resolution_x, self.scene.render.resolution_y = w, h
        self.src.image, self.normal.image = img, nimg
        bpy.ops.render.render(scene=self.scene.name)
        bpy.data.images["Render Result"].save_render(path, scene=self.scene)
        den = bpy.data.images.load(path, check_existing=False)
        px = np.empty(w * h * 4, dtype=np.float32)
        den.pixels.foreach_get(px)
        bpy.data.images.remove(den)
        return px.reshape(h, w, 4)[:, :, :3]


def _encode_srgb(rgb, path):
    """Writes the atlas as 8-bit sRGB, divided by its 99.9th percentile; returns that scale and the value range."""
    h, w, _ = rgb.shape
    lum = rgb.max(axis=2)
    covered = lum > 1e-6
    p50, p99, p999 = (float(np.percentile(lum[covered], q)) for q in (50, 99, 99.9))
    ldr = _to_srgb(np.clip(rgb / p999, 0, 1))
    img = bpy.data.images.new(os.path.basename(path), w, h, alpha=False, float_buffer=False)
    img.colorspace_settings.name = "Non-Color"
    img.pixels.foreach_set(np.dstack([ldr, np.ones((h, w))]).astype(np.float32).ravel())
    img.filepath_raw = path
    img.file_format = "PNG"
    img.save()
    bpy.data.images.remove(img)
    return {"scale": round(p999, 4), "p50": round(p50, 4), "p99": round(p99, 4), "max": round(float(lum.max()), 3)}


def _to_srgb(x):
    """Linear to the sRGB transfer curve."""
    return np.where(x <= 0.0031308, x * 12.92, 1.055 * np.power(np.maximum(x, 0), 1 / 2.4) - 0.055)


# ---------------------------------------------------------------- export and renders

def _export_room(room_id, out):
    """Writes the room's geometry (material names only, no images) and its scanned models (with textures)."""
    objs = [o for o in bpy.data.objects if o.type == "MESH" and o.get("room") == room_id]
    built = [o for o in objs if "model" not in o]
    models = [o for o in objs if "model" in o]
    _export(built, os.path.join(out, f"{room_id}.glb"), "NONE")
    if models:
        _export(models, os.path.join(out, f"{room_id}-props.glb"), "AUTO")


def _export(objs, path, images):
    """Exports the objects as a Y-up GLB with their custom properties as extras."""
    _select(objs)
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_texcoords=True,
                              export_normals=True, export_materials="EXPORT", export_image_format=images,
                              export_yup=True, export_extras=True, export_lights=False, export_cameras=False,
                              use_mesh_vertices=True)


def _render_views(plan, args):
    """Cycles reference renders from the plan's views, at the plan's exposure through AgX."""
    sc = bpy.context.scene
    sc.cycles.samples = args.render_samples
    sc.cycles.use_denoising = True
    sc.render.resolution_x, sc.render.resolution_y = 1280, 800
    sc.view_settings.view_transform = "AgX"
    sc.view_settings.exposure = plan["exposure"]
    s = sc.render.image_settings
    s.file_format, s.color_depth = "PNG", "8"
    wanted = args.views.split(",") if args.views else None
    for v in plan["views"]:
        if wanted and v["id"] not in wanted:
            continue
        cd = bpy.data.cameras.new(v["id"])
        cd.sensor_fit = "VERTICAL"
        cd.angle_y = math.radians(v["fov"])
        cd.clip_start = 0.05
        cam = bpy.data.objects.new(v["id"], cd)
        cam.location = v["pos"]
        cam.rotation_euler = (Vector(v["look"]) - Vector(v["pos"])).to_track_quat("-Z", "Y").to_euler()
        sc.collection.objects.link(cam)
        sc.camera = cam
        sc.render.filepath = os.path.join(args.out, f"ref_{v['id']}.png")
        t = time.time()
        bpy.ops.render.render(write_still=True)
        print(f"render {v['id']}: {time.time() - t:.1f}s")


def _write_build_json(stats, path):
    """Writes build.json, keeping earlier rooms of the same plan that this run didn't rebake."""
    if os.path.exists(path):
        old = json.load(open(path))
        if old.get("planHash") == stats["planHash"]:
            for rid, room in old.get("rooms", {}).items():
                stats["rooms"].setdefault(rid, room)
    json.dump(stats, open(path, "w"), indent=1)


def _since(t):
    """Seconds since t, rounded."""
    return round(time.time() - t, 2)


def _parse_args():
    """The command line after Blender's `--`."""
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    p = argparse.ArgumentParser()
    p.add_argument("--plan", required=True)
    p.add_argument("--assets", required=True)
    p.add_argument("--out", required=True)
    p.add_argument("--rooms", help="comma-separated rooms to bake and export; all by default")
    p.add_argument("--lm-size", type=int, default=2048)
    p.add_argument("--samples", type=int, default=2048)
    p.add_argument("--clamp", type=float, default=4.0)
    p.add_argument("--pack-margin", type=int, default=6)
    p.add_argument("--render-samples", type=int, default=256, help="0 skips the reference renders")
    p.add_argument("--views", help="comma-separated views to render; all by default")
    p.add_argument("--no-bake", action="store_true", help="build, unwrap and export without baking or build.json")
    return p.parse_args(argv)


ARGS = _parse_args()

if __name__ == "__main__":
    main()
