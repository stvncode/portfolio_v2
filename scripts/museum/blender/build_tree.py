"""Builds the hall's Christmas tree as a glTF model, laid out like the downloaded ones (headless Blender 5.3).

Run by scripts/museum/build.mjs:
  Blender -b --factory-startup -P build_tree.py -- --out <dir>

Writes to --out:
- christmas_tree.gltf with its buffer and textures: the tree in its planter, decorated, with presents around it. It
  stands on the origin. Its materials are named tree_*. Its lamps are bare points: the page draws their glow and
  build_rooms.py puts lights on them.
- sprigs_color.png and sprigs_normal.png: the atlas of fir sprigs, modelled needle by needle and seen from above.

Vertex colours hold what the browser can't work out for a tree: how much daylight gets between the branches, plus the
warm light of the lamps nearby.
"""
import argparse
import math
import os
import sys

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree

SEED = 24
UP = np.array([0.0, 0.0, 1.0])

# The atlas: its size in pixels, its columns and rows of sprigs, and the clear edge round each, as a share of the atlas.
# It is what the site ships: resizing it later would leave noise in its clear edges.
ATLAS = 1024
CELLS = (2, 3)
CELL_EDGE = 0.004
# It is rendered this many times larger, then averaged.
OVERSAMPLE = 2
ATLAS_SAMPLES = 16
# The atlas is this much brighter than the needles and their vertex colours take it back, so those can go over 1.
COLOR_GAIN = 2.0

# A sprig in the atlas is 1 long and at most this wide, and its needles are in the same unit.
SPRIG_WIDTH = 0.66
NEEDLE = {"length": 0.036, "width": 0.0034, "pitch": 0.0036}
NEEDLE_DARK = np.array([0.016, 0.070, 0.022])
NEEDLE_LIGHT = np.array([0.095, 0.205, 0.048])
TWIG = np.array([0.075, 0.05, 0.028])

# The tree in metres: the lowest and highest whorl of branches, and how far out the lowest reaches.
LOW, HIGH = 1.0, 5.75
REACH = 2.0
STAR_AT = 5.98
PLANTER = {"side": 1.0, "height": 0.72}
LAMP_COLOR = np.array([1.0, 0.72, 0.42])

RED, DEEP_RED = np.array([0.40, 0.012, 0.016]), np.array([0.21, 0.006, 0.012])
GOLD, PALE_GOLD = np.array([0.83, 0.52, 0.16]), np.array([0.9, 0.74, 0.46])
CREAM, GREEN = np.array([0.74, 0.68, 0.56]), np.array([0.018, 0.085, 0.042])
PAINT, VINYL = np.array([0.70, 0.67, 0.59]), np.array([0.015, 0.015, 0.016])


def main():
    args = _parse_args()
    os.makedirs(args.out, exist_ok=True)
    color, normal = (os.path.join(args.out, f"sprigs_{name}.png") for name in ("color", "normal"))
    _render_atlas(color, normal)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    parts = _grow(np.random.default_rng(SEED))
    materials = _make_materials(color, normal)
    for name, part in parts.items():
        part.link(name, materials[name])
        print(f"tree {name}: {part.count} vertices, {len(part.faces)} faces")
    bpy.ops.export_scene.gltf(filepath=os.path.join(args.out, "christmas_tree.gltf"), export_format="GLTF_SEPARATE",
                              export_yup=True, export_normals=True, export_texcoords=True, use_mesh_vertices=True)


class Part:
    """Collects vertices and faces with their normals, UVs and colours, and turns them into one object."""

    def __init__(self):
        self.vertices, self.faces, self.normals, self.uvs, self.colors, self.count = [], [], [], [], [], 0

    def add(self, vertices, faces, normals=None, uvs=None, colors=None):
        """Adds a piece of surface, or bare points without `faces`. The faces index into `vertices`."""
        self.vertices.append(vertices)
        self.faces.extend((np.asarray(faces, int) + self.count).tolist())
        self.normals.append(normals)
        self.uvs.append(uvs)
        self.colors.append(colors)
        self.count += len(vertices)

    def link(self, name, material):
        """The object, in the scene."""
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(np.vstack(self.vertices), [], self.faces)
        corners = np.empty(len(mesh.loops), np.int32)
        mesh.loops.foreach_get("vertex_index", corners)
        if self.uvs[0] is not None:
            mesh.uv_layers.new(name="UVMap").uv.foreach_set("vector", np.vstack(self.uvs)[corners].astype(np.float32).ravel())
        if self.colors[0] is not None:
            colors = np.vstack(self.colors)
            layer = mesh.color_attributes.new("Color", "FLOAT_COLOR", "POINT")
            layer.data.foreach_set("color", np.hstack([colors, np.ones((len(colors), 1))]).astype(np.float32).ravel())
        if all(normals is not None for normals in self.normals):
            free = mesh.attributes.new("custom_normal", "FLOAT_VECTOR", "POINT")
            free.data.foreach_set("vector", np.vstack(self.normals).astype(np.float32).ravel())
        if material:
            mesh.materials.append(material)
        obj = bpy.data.objects.new(name, mesh)
        bpy.context.scene.collection.objects.link(obj)
        return obj


class Shade:
    """How much daylight gets through the branches to a point, by rays that lose half their light at every sprig they cross."""

    PASSES = 0.5
    RANGE = 2.2

    def __init__(self, sprigs):
        points = np.vstack([sprig["points"] for sprig in sprigs])
        quads = np.concatenate([CARD + index * len(sprig["points"]) for index, sprig in enumerate(sprigs)])
        self.tree = BVHTree.FromPolygons(points.tolist(), quads.tolist())
        # Evenly spread directions over the whole sphere.
        k = np.arange(48) + 0.5
        z, angle = 1 - 2 * k / 48, math.pi * (1 + math.sqrt(5)) * k
        self.rays = np.stack([np.cos(angle) * np.sqrt(1 - z * z), np.sin(angle) * np.sqrt(1 - z * z), z], 1)

    def at(self, point, normal):
        """The share of light, 0 to 1, over the half space in front of `normal`; more of it comes from above."""
        total = reached = 0.0
        for ray in self.rays:
            facing = float(ray @ normal)
            if facing <= 0.05:
                continue
            weight = facing * (0.65 + 0.35 * ray[2])
            total += weight
            light, start, left = 1.0, Vector(point + normal * 0.015), self.RANGE
            while light > 0.05 and left > 0:
                hit, _, _, distance = self.tree.ray_cast(start, Vector(ray), left)
                if hit is None:
                    break
                light *= self.PASSES
                start, left = hit + Vector(ray) * 0.01, left - distance - 0.01
            reached += weight * light
        return 0.06 + 0.94 * reached / total


# ---------------------------------------------------------------- the sprigs

def _render_atlas(color_path, normal_path):
    """Models one sprig per cell and renders their colour, cut out, and their normals from straight above."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    rng = np.random.default_rng(SEED)
    part = Part()
    columns, rows = CELLS
    for index in range(columns * rows):
        _model_sprig(part, rng, *_cell(index))
    obj = part.link("sprigs", None)
    scene = bpy.context.scene
    camera = bpy.data.cameras.new("atlas")
    camera.type, camera.ortho_scale, camera.clip_end = "ORTHO", 1.0, 10
    scene.camera = bpy.data.objects.new("atlas", camera)
    scene.camera.location = (0.5, 0.5, 5)
    scene.collection.objects.link(scene.camera)
    scene.render.engine = "CYCLES"
    scene.cycles.samples, scene.cycles.use_denoising = ATLAS_SAMPLES, False
    scene.render.film_transparent = True
    scene.render.resolution_x = scene.render.resolution_y = ATLAS * OVERSAMPLE
    scene.view_settings.view_transform = "Raw"
    scene.render.image_settings.file_format, scene.render.image_settings.color_depth = "OPEN_EXR", "32"

    obj.data.materials.append(_flat_material("color"))
    color = _render_pixels(color_path)
    obj.data.materials[0] = _flat_material("normal")
    normal = _render_pixels(normal_path)

    alpha = np.clip(color[..., 3:], 0, 1)
    solid = _bleed(color[..., :3] / np.maximum(alpha, 1e-4), alpha[..., 0] > 0.5)
    _save_png(color_path, np.dstack([_to_srgb(solid * COLOR_GAIN), alpha]))
    facing = _bleed(normal[..., :3] / np.maximum(normal[..., 3:], 1e-4), alpha[..., 0] > 0.5)
    _save_png(normal_path, np.dstack([facing, np.ones_like(alpha)]))


def _model_sprig(part, rng, x0, y0, scale):
    """A flat fir sprig along +x: a stem, side shoots shorter toward the tip, their own small shoots, all in needles."""
    stem = _shoot(np.zeros(3), 0.0, 0.965, rng.uniform(-0.05, 0.05))
    shoots = [stem]
    t, side = 0.06, 1 if rng.random() < 0.5 else -1
    while t < 0.95:
        base, heading = _along(stem, t)
        length = 0.4 * min(1.0, ((t + 0.05) / 0.22)) ** 0.5 * (1 - t) ** 0.72 * rng.uniform(0.8, 1.12)
        shoot = _shoot(base, heading + side * math.radians(rng.uniform(42, 56)), length, -side * rng.uniform(0.1, 0.45))
        shoots.append(shoot)
        twin = side
        for u in np.arange(0.3, 0.8, 0.13) if length > 0.15 else ():
            at, turn = _along(shoot, u + rng.uniform(-0.03, 0.03))
            small = length * 0.44 * (1 - 0.75 * u) * rng.uniform(0.75, 1.2)
            shoots.append(_shoot(at, turn + twin * math.radians(rng.uniform(40, 54)), small, -twin * 0.2))
            twin = -twin
        t += rng.uniform(0.042, 0.06)
        side = -side

    def place(points):
        return points * scale + np.array([x0, y0, 0])

    for index, shoot in enumerate(shoots):
        points = shoot["points"]
        radius = 0.0055 if index == 0 else 0.0026
        _tube(part, place(points), np.linspace(radius, radius * 0.45, len(points)) * scale, TWIG, sides=5)
        _needles(part, rng, shoot, place)


def _shoot(base, heading, length, curl):
    """A shoot from `base` in the xy plane that turns by `curl` radians along the way, as points with their headings."""
    steps = max(5, int(length * 40))
    headings = heading + curl * np.linspace(0, 1, steps)
    stride = length / (steps - 1)
    moves = np.stack([np.cos(headings[:-1]), np.sin(headings[:-1]), np.zeros(steps - 1)], 1) * stride
    points = np.vstack([base, base + np.cumsum(moves, 0)])
    return {"points": points, "headings": headings, "length": length}


def _along(shoot, t):
    """The point and heading a share `t` along a shoot."""
    index = min(1.0, max(0.0, t)) * (len(shoot["points"]) - 1)
    low = min(int(index), len(shoot["points"]) - 2)
    share = index - low
    return (shoot["points"][low] * (1 - share) + shoot["points"][low + 1] * share, shoot["headings"][low])


def _needles(part, rng, shoot, place):
    """Four rows of needles along a shoot: two out to the sides and two over the top."""
    count = max(4, int(shoot["length"] / NEEDLE["pitch"]))
    fresh = rng.uniform(-0.16, 0.16)
    for side, lift, fan in ((-1, 0.12, 62), (1, 0.12, 62), (-1, 0.75, 46), (1, 0.75, 46)):
        t = np.clip((np.arange(count) + rng.uniform(0, 1, count)) / count, 0, 1)
        index = t * (len(shoot["points"]) - 1)
        low = np.minimum(index.astype(int), len(shoot["points"]) - 2)
        share = (index - low)[:, None]
        base = shoot["points"][low] * (1 - share) + shoot["points"][low + 1] * share
        # Toward the tip of a shoot the needles close up around its bud.
        spread = np.radians(fan + rng.normal(0, 7, count)) * (1 - 0.55 * t ** 6)
        heading = shoot["headings"][low] + side * spread
        rise = lift + rng.normal(0, 0.14, count)
        direction = np.stack([np.cos(heading) * np.cos(rise), np.sin(heading) * np.cos(rise), np.sin(rise)], 1)
        length = NEEDLE["length"] * rng.uniform(0.8, 1.15, count) * (0.62 + 0.38 * np.minimum(1, (1 - t) / 0.12))
        length *= min(1, 0.55 + shoot["length"] * 3)
        across = np.cross(direction, UP)
        across /= np.linalg.norm(across, axis=1, keepdims=True)
        over = np.cross(across, direction)
        half = NEEDLE["width"] / 2 * rng.uniform(0.85, 1.15, count)[:, None]
        middle = base + direction * (length * 0.45)[:, None]
        tip = base + direction * length[:, None] + over * (length * 0.08)[:, None]
        corners = np.stack([base, middle - across * half, middle + over * half * 0.9, middle + across * half, tip], 1)
        vertices = place(corners.reshape(-1, 3))
        first = np.arange(count)[:, None] * 5
        faces = (first[:, None] + np.array([[0, 2, 1], [0, 3, 2], [1, 2, 4], [2, 3, 4]])).reshape(-1, 3)
        tone = np.clip(rng.beta(2, 2.8, count) + fresh + 0.3 * t ** 3 + (0.12 if lift > 0.5 else -0.05), 0, 1)[:, None]
        colors = NEEDLE_DARK * (1 - tone) + NEEDLE_LIGHT * tone
        part.add(vertices, faces, colors=np.repeat(colors, 5, 0))


def _cell(index):
    """Where a sprig starts in the atlas and its scale: the middle of its cell's left edge, inside the clear edge."""
    columns, rows = CELLS
    column, row = index % columns, index // columns
    return column / columns + CELL_EDGE, (row + 0.5) / rows, 1 / columns - 2 * CELL_EDGE


def _flat_material(kind):
    """Shows the vertex colours, darker deep between the needles, or the normals as colours, without any lighting."""
    material = bpy.data.materials.new(kind)
    nodes, links = material.node_tree.nodes, material.node_tree.links
    nodes.clear()
    emission, out = nodes.new("ShaderNodeEmission"), nodes.new("ShaderNodeOutputMaterial")
    links.new(emission.outputs["Emission"], out.inputs["Surface"])
    mix = nodes.new("ShaderNodeVectorMath")
    if kind == "normal":
        mix.operation = "MULTIPLY_ADD"
        links.new(nodes.new("ShaderNodeNewGeometry").outputs["Normal"], mix.inputs[0])
        mix.inputs[1].default_value = mix.inputs[2].default_value = (0.5, 0.5, 0.5)
    else:
        mix.operation = "MULTIPLY"
        color = nodes.new("ShaderNodeVertexColor")
        color.layer_name = "Color"
        occlusion = nodes.new("ShaderNodeAmbientOcclusion")
        occlusion.inputs["Distance"].default_value = 0.03
        lifted = nodes.new("ShaderNodeMapRange")
        lifted.inputs["To Min"].default_value = 0.22
        links.new(occlusion.outputs["AO"], lifted.inputs["Value"])
        links.new(color.outputs["Color"], mix.inputs[0])
        links.new(lifted.outputs["Result"], mix.inputs[1])
    links.new(mix.outputs["Vector"], emission.inputs["Color"])
    return material


# ---------------------------------------------------------------- the tree

def _grow(rng):
    """Every part of the tree by its material: the branches first, then what hangs on them and stands under them."""
    sprigs, tips = _branches(rng)
    lamps = _hang_lamps(rng, sprigs)
    shade = Shade(sprigs)
    glow = KDTree(len(lamps))
    for index, lamp in enumerate(lamps):
        glow.insert(lamp, index)
    glow.balance()

    parts = {name: Part() for name in ("tree_needles", "tree_matte", "tree_shiny", "tree_satin", "tree_lamps", "tree_star")}
    _add_sprigs(parts["tree_needles"], sprigs, shade, glow)
    parts["tree_lamps"].add(np.array(lamps), [])
    _add_ornaments(parts, rng, tips, shade, glow)
    _add_star(parts["tree_star"])
    _add_core(parts)
    _add_planter(parts, shade)
    _add_presents(parts, rng, shade)
    return parts


def _reach(height):
    """How far out the branches come at a height."""
    share = np.clip((height - LOW) / (HIGH - LOW), 0, 1)
    return REACH * (1 - share) ** 0.88 + 0.09


def _branches(rng):
    """The sprigs of every branch, whorl by whorl, and the tips that ornaments can hang from."""
    sprigs, tips = [], []
    height = LOW
    while height < HIGH:
        share = (height - LOW) / (HIGH - LOW)
        count = round(16 - 10.5 * share ** 0.75)
        turn = rng.uniform(0, 2 * math.pi)
        for index in range(count):
            azimuth = turn + (index + rng.uniform(-0.16, 0.16)) / count * 2 * math.pi
            out = _reach(height) * rng.uniform(0.87, 1.05)
            rise = math.radians(-9 + 46 * share ** 1.4 + rng.normal(0, 4))
            end = np.array([math.cos(azimuth) * out, math.sin(azimuth) * out, height + rng.uniform(-0.06, 0.06)])
            _branch(rng, sprigs, tips, end, azimuth, rise, out, share)
        height += 0.27 - 0.13 * share
    # The leader: the shoots right under the star stand up around it.
    for index in range(7):
        azimuth = index / 7 * 2 * math.pi + 0.3
        sprigs.append(_sprig(rng, np.array([0, 0, HIGH - 0.2]), azimuth, math.radians(62), 0.42, 0.0, 1.0))
    return sprigs, tips


def _branch(rng, sprigs, tips, end, azimuth, rise, length, share):
    """One branch that ends at `end`: a sprig at its tip and pairs of them further in, some hanging to close the gaps."""
    direction = _direction(azimuth, rise)
    size = float(np.clip(length * 0.36, 0.3, 0.6))
    sag = 0.2 * (1 - share) + 0.02
    start = end - direction * size
    start[2] += sag * size * 0.8
    sprigs.append(_sprig(rng, start, azimuth, rise - 0.1, size, sag, share))
    tips.append((sprigs[-1], share))
    for along, fan, scale in ((0.86, 34, 0.9), (0.72, 42, 0.9), (0.57, 50, 0.86), (0.42, 58, 0.8)):
        if length * along < 0.22:
            break
        at = end - direction * length * (1 - along)
        at[2] += sag * size * 0.9
        for side in (-1, 1):
            heading = azimuth + side * math.radians(fan + rng.normal(0, 6))
            sprigs.append(_sprig(rng, at + rng.normal(0, 0.02, 3), heading, rise + rng.normal(-0.1, 0.12), size * scale, sag, share))
        if along > 0.8:
            tips.append((sprigs[-1], share))
    # Seen from the front, level sprigs are thin lines: these hang down over the gap to the whorl below.
    for _ in range(3):
        at = end - direction * length * rng.uniform(0.16, 0.5)
        heading = azimuth + rng.normal(0, 0.4)
        sprigs.append(_sprig(rng, at, heading, rise - rng.uniform(0.4, 0.95), size * rng.uniform(0.75, 1.0), sag * 0.5, share))


# The faces of a sprig's card, facing up: three rows of two along its stem.
CARD = np.array([[i * 3 + j, i * 3 + 1 + j, i * 3 + 4 + j, i * 3 + 3 + j] for i in range(3) for j in range(2)])


def _sprig(rng, base, azimuth, rise, length, sag, share):
    """A placed sprig: its curved surface as a grid of points, its outward normals and its cell of the atlas."""
    along = _direction(azimuth, rise)
    across = np.cross(along, UP)
    across /= np.linalg.norm(across)
    roll = rng.normal(0, 0.3)
    over = np.cross(across, along)
    across, over = across * math.cos(roll) + over * math.sin(roll), over * math.cos(roll) - across * math.sin(roll)
    s, t = np.meshgrid(np.linspace(0, 1, 4), np.linspace(-1, 1, 3), indexing="ij")
    s, t = s.ravel()[:, None], t.ravel()[:, None]
    width = length * SPRIG_WIDTH / 2
    points = base + along * length * s + across * width * t - over * (0.16 * width * np.abs(t)) - UP * (sag * length * s ** 2)
    outward = points * [1, 1, 0]
    outward /= np.maximum(np.linalg.norm(outward, axis=1, keepdims=True), 0.05)
    normals = 0.5 * over + 0.7 * outward + 0.3 * UP
    normals /= np.linalg.norm(normals, axis=1, keepdims=True)
    return {"points": points, "normals": normals, "over": over, "cell": int(rng.integers(CELLS[0] * CELLS[1])),
            "flip": rng.random() < 0.5, "s": s, "t": t, "share": share}


def _add_sprigs(part, sprigs, shade, glow):
    """The sprigs as cut-out cards, one-sided: the page shows their backs too, lit like the tree's surface there."""
    for sprig in sprigs:
        x0, y0, scale = _cell(sprig["cell"])
        side = -sprig["t"] if sprig["flip"] else sprig["t"]
        uvs = np.hstack([x0 + sprig["s"] * scale, y0 + side * scale * SPRIG_WIDTH / 2])
        light = np.array([_light(point, normal, shade, glow) for point, normal in zip(sprig["points"], sprig["normals"])])
        part.add(sprig["points"], CARD, normals=sprig["normals"], uvs=uvs, colors=light / COLOR_GAIN)


def _light(point, normal, shade, glow):
    """The light at a spot on the tree: the share of daylight that gets there, and the warm shine of the lamps around it."""
    warm = sum(1 / (1 + (distance / 0.075) ** 2) for _, _, distance in glow.find_range(point, 0.4))
    return shade.at(point, normal) + min(0.9, 0.9 * warm) * LAMP_COLOR


def _light_under(point, normal, shade):
    """The light on what stands under the branches: the daylight that gets there, and a warm fill from the lamps above."""
    return shade.at(point, normal) * min(1.0, 0.45 + point[2] * 2.2) + 0.2 * LAMP_COLOR


# ---------------------------------------------------------------- the decorations

def _hang_lamps(rng, sprigs):
    """Where the lamps sit: on the sprigs near the tree's surface, evenly spread and closer together higher up."""
    lamps = []
    grid = {}
    order = rng.permutation(np.tile(np.arange(len(sprigs)), 6))
    for index in order:
        sprig = sprigs[index]
        s, t = rng.uniform(0.35, 0.97), rng.uniform(-0.7, 0.7) * 0.6
        row = min(2, int(s * 3))
        mix = s * 3 - row
        spine = sprig["points"].reshape(4, 3, 3)
        point = spine[row, 1] * (1 - mix) + spine[row + 1, 1] * mix + (spine[row, 2] - spine[row, 1]) * t + sprig["over"] * 0.018
        if point[2] < 0.75 or math.hypot(point[0], point[1]) < _reach(point[2]) * 0.72:
            continue
        gap = 0.245 - 0.07 * sprig["share"]
        key = tuple(np.floor(point / 0.25).astype(int))
        near = [other for dx in (-1, 0, 1) for dy in (-1, 0, 1) for dz in (-1, 0, 1)
                for other in grid.get((key[0] + dx, key[1] + dy, key[2] + dz), [])]
        if any(np.linalg.norm(point - other) < gap for other in near):
            continue
        grid.setdefault(key, []).append(point)
        lamps.append(point)
    return lamps


def _add_ornaments(parts, rng, tips, shade, glow):
    """Baubles in red and gold on the branch tips, with a few small records between them, none close to another."""
    hung = []
    kinds = [("tree_shiny", RED), ("tree_shiny", GOLD), ("tree_satin", RED),
             ("tree_satin", PALE_GOLD), ("tree_shiny", DEEP_RED), ("tree_satin", GOLD)]
    for index in rng.permutation(len(tips)):
        sprig, share = tips[index]
        size = (0.083 - 0.034 * share) * rng.uniform(0.84, 1.16)
        # From just inside the sprig's tip.
        at = sprig["points"].reshape(4, 3, 3)[3, 1] * [0.965, 0.965, 1] - UP * (size + 0.028)
        gap = 0.41 - 0.12 * share
        if at[2] < 0.72 or any(np.linalg.norm(at - other) < gap for other in hung):
            continue
        hung.append(at)
        outward = _direction(math.atan2(at[1], at[0]), 0)
        light = _light(at + outward * size, outward, shade, glow)
        if len(hung) % 11 == 5:
            _add_record(parts, at, outward, size * 1.25, light)
            continue
        material, color = kinds[int(rng.integers(len(kinds)))]
        ball, faces = _ball(18, 11)
        parts[material].add(at + ball * size, faces, normals=ball, colors=np.clip(color * light, 0, 1) * np.ones((len(ball), 1)))
        _tube(parts["tree_shiny"], np.array([at + UP * size * 0.96, at + UP * (size * 1.0 + 0.018)]), np.array([0.012, 0.012]),
              np.clip(PALE_GOLD * light, 0, 1), sides=8, cap=True)
    print(f"tree ornaments: {len(hung)}")


def _add_record(parts, at, outward, size, light):
    """A small record at a branch tip, its label facing out."""
    side = np.cross(UP, outward)
    angle = np.linspace(0, 2 * math.pi, 28, endpoint=False)
    ring = np.cos(angle)[:, None] * side + np.sin(angle)[:, None] * UP
    for radius, depth, color, part in ((1.0, 0.006, VINYL, parts["tree_matte"]), (0.36, 0.0085, RED, parts["tree_satin"])):
        tint = np.clip(color * light, 0, 1)
        for face in (1, -1):
            rim = at + ring * size * radius + outward * depth * face
            disc = np.vstack([at + outward * depth * face, rim])
            fan = np.array([[0, 1 + i, 1 + (i + 1) % 28] for i in range(28)])
            part.add(disc, fan if face > 0 else fan[:, ::-1], normals=np.tile(outward * face, (29, 1)), colors=np.tile(tint, (29, 1)))
        band = np.vstack([at + ring * size * radius + outward * depth, at + ring * size * radius - outward * depth])
        sides = np.array([[i, 28 + i, 28 + (i + 1) % 28, (i + 1) % 28] for i in range(28)])
        part.add(band, sides, normals=np.vstack([ring, ring]), colors=np.tile(tint, (56, 1)))


def _add_star(part):
    """A faceted five-pointed star that faces the doors, on the tip of the tree."""
    middle = np.array([0, 0, STAR_AT + 0.24])
    rim = []
    for index in range(10):
        angle, radius = math.pi / 2 + index * math.pi / 5, 0.31 if index % 2 == 0 else 0.128
        rim.append(middle + np.array([math.cos(angle) * radius, 0, math.sin(angle) * radius]))
    for depth in (-0.075, 0.075):
        peak = middle + np.array([0, depth, 0])
        for index in range(10):
            corners = np.array([peak, rim[index], rim[(index + 1) % 10]])
            _facet(part, corners, np.array([0, depth, 0]), GOLD)
    _tube(part, np.array([[0, 0, HIGH - 0.05], [0, 0, STAR_AT + 0.13]]), np.array([0.018, 0.012]), GOLD, sides=8)


def _add_core(parts):
    """The trunk, and a dark cone of needles inside the branches that keeps the daylight behind the tree from shining through."""
    _tube(parts["tree_matte"], np.array([[0, 0, 0.6], [0, 0, 1.3], [0, 0, HIGH]]), np.array([0.1, 0.085, 0.015]), TWIG * 0.5, sides=12)
    heights, sides = np.linspace(LOW + 0.12, HIGH - 0.3, 16), 18
    angle = np.linspace(0, 2 * math.pi, sides + 1)
    ring = np.stack([np.cos(angle), np.sin(angle), angle * 0], 1)
    vertices = np.vstack([ring * 0.42 * _reach(height) + UP * height for height in heights])
    # Back and forth over the densest part of a sprig, so the cone shows needles without a seam.
    x0, y0, scale = _cell(0)
    row, column = np.divmod(np.arange(len(vertices)), sides + 1)
    uvs = np.stack([x0 + scale * (0.3 + 0.3 * (column % 2)), y0 + scale * (0.04 + 0.1 * (row % 2))], 1)
    faces = [[r * (sides + 1) + i, r * (sides + 1) + i + 1, (r + 1) * (sides + 1) + i + 1, (r + 1) * (sides + 1) + i]
             for r in range(len(heights) - 1) for i in range(sides)]
    normals = np.tile(ring, (len(heights), 1))
    parts["tree_needles"].add(vertices, faces, normals=normals, uvs=uvs, colors=np.full((len(vertices), 3), 0.09 / COLOR_GAIN))


def _add_planter(parts, shade):
    """A square box planter like those of Versailles: framed panels, corner posts with gilt balls, on short feet."""
    side, height = PLANTER["side"], PLANTER["height"]
    half, matte = side / 2, parts["tree_matte"]

    def box(lo, hi, color):
        _box(matte, np.array(lo), np.array(hi), color, shade)

    box((-half + 0.05, -half + 0.05, 0.12), (half - 0.05, half - 0.05, height - 0.06), PAINT * 0.86)
    box((-half + 0.06, -half + 0.06, height - 0.075), (half - 0.06, half - 0.06, height - 0.055), TWIG * 0.35)
    for x in (-1, 1):
        for y in (-1, 1):
            cx, cy = x * (half - 0.045), y * (half - 0.045)
            box((cx - 0.045, cy - 0.045, 0), (cx + 0.045, cy + 0.045, height), PAINT)
            ball, faces = _ball(18, 11)
            at = np.array([cx, cy, height + 0.055])
            light = _light_under(at, _direction(math.atan2(y, x), 0.5), shade)
            parts["tree_shiny"].add(at + ball * 0.055, faces, normals=ball, colors=np.tile(GOLD * light, (len(ball), 1)))
    for low, high in ((0.1, 0.19), (height - 0.11, height - 0.03)):
        for sign in (-1, 1):
            face = sorted((sign * (half - 0.055), sign * (half - 0.012)))
            box((-half + 0.09, face[0], low), (half - 0.09, face[1], high), PAINT)
            box((face[0], -half + 0.09, low), (face[1], half - 0.09, high), PAINT)
    for sign in (-1, 1):
        face = sorted((sign * (half - 0.055), sign * (half - 0.02)))
        box((-0.045, face[0], 0.19), (0.045, face[1], height - 0.11), PAINT)
        box((face[0], -0.045, 0.19), (face[1], 0.045, height - 0.11), PAINT)


def _add_presents(parts, rng, shade):
    """Wrapped presents with ribbons and bows on the floor under the branches, a few small ones on top of others."""
    papers = [(DEEP_RED * 1.5, PALE_GOLD), (CREAM, RED), (GREEN, PALE_GOLD), (RED, CREAM), (GOLD * 0.8, DEEP_RED),
              (CREAM * 0.95, GREEN * 1.4), (DEEP_RED, GOLD)]
    placed = []
    # Enough tries to find room for all of them.
    for _ in range(400):
        big = len(placed) < 7
        w, d = rng.uniform(*((0.4, 0.62) if big else (0.2, 0.36)), 2)
        h = rng.uniform(0.2, 0.46) if big else rng.uniform(0.12, 0.26)
        angle, radius = rng.uniform(0, 2 * math.pi), rng.uniform(1.0, 1.5) if big else rng.uniform(1.15, 1.72)
        reach = math.hypot(w, d) / 2
        x, y = math.cos(angle) * radius, math.sin(angle) * radius
        under = max(abs(x), abs(y)) < PLANTER["side"] / 2 + reach * 0.85
        if under or any(math.hypot(x - a, y - b) < (reach + r) * 0.92 for a, b, r, *_ in placed):
            continue
        placed.append((x, y, reach, h, w, d, angle + rng.normal(0, 0.5)))
        if len(placed) == 17:
            break
    boxes = [((x, y, 0.0), (w, d, h), turn) for x, y, _, h, w, d, turn in placed]
    for x, y, _, h, w, d, turn in placed[:3]:
        boxes.append(((x, y, h + 0.004), (w * 0.55, d * 0.55, h * 0.45), turn + 0.5))
    for index, (at, size, turn) in enumerate(boxes):
        paper, ribbon = papers[index % len(papers)]
        _present(parts, np.array(at), np.array(size), turn, paper, ribbon, shade)
    print(f"tree presents: {len(boxes)}")


def _present(parts, at, size, turn, paper, ribbon, shade):
    """One wrapped box with a ribbon both ways round it and a bow on top."""
    c, s = math.cos(turn), math.sin(turn)
    matrix = np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]])
    w, d, h = size
    _box(parts["tree_matte"], np.array([-w / 2, -d / 2, 0]), np.array([w / 2, d / 2, h]), paper, shade, matrix, at)
    band = max(0.022, min(w, d) * 0.1) / 2
    lift = 0.0035
    _box(parts["tree_satin"], np.array([-band, -d / 2 - lift, 0]), np.array([band, d / 2 + lift, h + lift]), ribbon, shade, matrix, at)
    _box(parts["tree_satin"], np.array([-w / 2 - lift, -band, 0]), np.array([w / 2 + lift, band, h + lift * 1.3]), ribbon, shade, matrix, at)
    light = _light_under(at + np.array([0, 0, h + 0.05]), UP, shade)
    loop = min(w, d) * 0.3
    bend = np.linspace(0, 2 * math.pi, 13)[:, None]
    for index in range(6):
        angle = index * math.pi / 3 + 0.3
        out, wide = np.array([math.cos(angle), math.sin(angle), 0]), np.array([-math.sin(angle), math.cos(angle), 0]) * band * 1.15
        # Each loop goes out and back, every other one higher.
        rise = 0.6 * (0.2 + 0.1 * (index % 2)) * (1 - np.cos(bend)) + 0.22 * np.sin(bend)
        middle = out * loop * 0.5 * (1 - np.cos(bend)) + UP * (h + 0.006 + loop * rise)
        strip = np.vstack([middle - wide, middle + wide]) @ matrix.T + at
        quads = np.array([[i, i + 1, i + 14, i + 13] for i in range(12)])
        along = np.gradient(middle, axis=0)
        normal = np.cross(along, wide) @ matrix.T
        normal /= np.maximum(np.linalg.norm(normal, axis=1, keepdims=True), 1e-9)
        parts["tree_satin"].add(strip, quads, normals=np.vstack([normal, normal]), colors=np.tile(np.clip(ribbon * light, 0, 1), (26, 1)))


# ---------------------------------------------------------------- materials

def _make_materials(color, normal):
    """The tree's materials. They take their colour from the vertex colours; the needles multiply the atlas by theirs."""
    materials = {
        "tree_matte": _material("tree_matte", roughness=0.55),
        "tree_shiny": _material("tree_shiny", roughness=0.12, metallic=0.9),
        "tree_satin": _material("tree_satin", roughness=0.42, metallic=0.55, two_sided=True),
        "tree_lamps": _material("tree_lamps", roughness=0.4),
        "tree_star": _material("tree_star", roughness=0.25, metallic=0.8, glow=1.5),
    }
    needles = _material("tree_needles", roughness=0.55, two_sided=True)
    nodes, links = needles.node_tree.nodes, needles.node_tree.links
    bsdf = nodes["Principled BSDF"]
    image = nodes.new("ShaderNodeTexImage")
    image.image = bpy.data.images.load(color)
    mix = nodes.new("ShaderNodeMix")
    mix.data_type, mix.blend_type = "RGBA", "MULTIPLY"
    mix.inputs["Factor"].default_value = 1.0
    shade = next(node for node in nodes if node.type == "VERTEX_COLOR")
    links.new(image.outputs["Color"], mix.inputs["A"])
    links.new(shade.outputs["Color"], mix.inputs["B"])
    links.new(mix.outputs["Result"], bsdf.inputs["Base Color"])
    clip = nodes.new("ShaderNodeMath")
    clip.operation, clip.inputs[1].default_value = "GREATER_THAN", 0.4
    links.new(image.outputs["Alpha"], clip.inputs[0])
    links.new(clip.outputs["Value"], bsdf.inputs["Alpha"])
    relief = nodes.new("ShaderNodeTexImage")
    relief.image = bpy.data.images.load(normal)
    relief.image.colorspace_settings.name = "Non-Color"
    bump = nodes.new("ShaderNodeNormalMap")
    links.new(relief.outputs["Color"], bump.inputs["Color"])
    links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    materials["tree_needles"] = needles
    return materials


def _material(name, roughness, metallic=0.0, glow=None, two_sided=False):
    """A principled material coloured by the vertex colours, glowing golden with strength `glow`."""
    material = bpy.data.materials.new(name)
    material.use_backface_culling = not two_sided
    nodes = material.node_tree.nodes
    bsdf = nodes["Principled BSDF"]
    bsdf.inputs["Roughness"].default_value, bsdf.inputs["Metallic"].default_value = roughness, metallic
    color = nodes.new("ShaderNodeVertexColor")
    color.layer_name = "Color"
    material.node_tree.links.new(color.outputs["Color"], bsdf.inputs["Base Color"])
    if glow:
        bsdf.inputs["Emission Color"].default_value = (*GOLD, 1)
        bsdf.inputs["Emission Strength"].default_value = glow
    return material


# ---------------------------------------------------------------- shapes

def _direction(azimuth, rise):
    """The unit vector `rise` radians up from the horizontal toward `azimuth`."""
    return np.array([math.cos(azimuth) * math.cos(rise), math.sin(azimuth) * math.cos(rise), math.sin(rise)])


def _tube(part, points, radii, color, sides=8, cap=False):
    """A round tube through `points`, closed at its ends with `cap`."""
    along = np.gradient(points, axis=0)
    along /= np.linalg.norm(along, axis=1, keepdims=True)
    helper = UP if abs(along[0][2]) < 0.9 else np.array([1.0, 0, 0])
    a = np.cross(along, helper)
    a /= np.linalg.norm(a, axis=1, keepdims=True)
    b = np.cross(along, a)
    angle = np.linspace(0, 2 * math.pi, sides, endpoint=False)
    ring = np.cos(angle)[None, :, None] * a[:, None] + np.sin(angle)[None, :, None] * b[:, None]
    vertices = (points[:, None] + ring * np.asarray(radii)[:, None, None]).reshape(-1, 3)
    rows = len(points)
    faces = [[r * sides + i, r * sides + (i + 1) % sides, (r + 1) * sides + (i + 1) % sides, (r + 1) * sides + i]
             for r in range(rows - 1) for i in range(sides)]
    part.add(vertices, faces, normals=ring.reshape(-1, 3), colors=np.tile(color, (len(vertices), 1)))
    if cap:
        for row, sign in ((0, -1), (rows - 1, 1)):
            fan = np.vstack([points[row], vertices[row * sides:(row + 1) * sides]])
            order = np.array([[0, 1 + i, 1 + (i + 1) % sides] for i in range(sides)])
            part.add(fan, order if sign > 0 else order[:, ::-1], normals=np.tile(along[row] * sign, (sides + 1, 1)),
                     colors=np.tile(color, (sides + 1, 1)))


def _ball(segments, rings):
    """A unit sphere as vertices, which are its normals too, and faces."""
    polar = np.linspace(0, math.pi, rings + 1)
    angle = np.linspace(0, 2 * math.pi, segments, endpoint=False)
    vertices = np.stack([np.outer(np.sin(polar), np.cos(angle)), np.outer(np.sin(polar), np.sin(angle)),
                         np.outer(np.cos(polar), np.ones(segments))], -1).reshape(-1, 3)
    faces = []
    for r in range(rings):
        for i in range(segments):
            a, b = r * segments + i, r * segments + (i + 1) % segments
            c, d = b + segments, a + segments
            faces.append([a, d, c] if r == 0 else [a, d, b] if r == rings - 1 else [a, d, c, b])
    return vertices, _triangles(faces)


def _box(part, lo, hi, color, shade, matrix=np.eye(3), at=np.zeros(3)):
    """A box whose faces are split up finely enough to carry the shade that falls on them."""
    for axis in range(3):
        u, v = [i for i in range(3) if i != axis]
        for sign in (-1, 1):
            count_u, count_v = (max(1, min(6, round((hi[i] - lo[i]) / 0.09))) for i in (u, v))
            normal = np.zeros(3)
            normal[axis] = sign
            points = []
            for a in np.linspace(lo[u], hi[u], count_u + 1):
                for b in np.linspace(lo[v], hi[v], count_v + 1):
                    point = np.zeros(3)
                    point[axis], point[u], point[v] = hi[axis] if sign > 0 else lo[axis], a, b
                    points.append(point)
            points = np.array(points) @ matrix.T + at
            normal = matrix @ normal
            quads = np.array([[i * (count_v + 1) + j, (i + 1) * (count_v + 1) + j, (i + 1) * (count_v + 1) + j + 1, i * (count_v + 1) + j + 1]
                              for i in range(count_u) for j in range(count_v)])
            first = points[quads[0]]
            if np.cross(first[1] - first[0], first[2] - first[1]) @ normal < 0:
                quads = quads[:, ::-1]
            light = np.array([_light_under(point, normal, shade) for point in points])
            part.add(points, quads, normals=np.tile(normal, (len(points), 1)), colors=np.clip(color * light, 0, 1))


def _facet(part, corners, outward, color):
    """One flat triangle that faces `outward`."""
    normal = np.cross(corners[1] - corners[0], corners[2] - corners[0])
    order = [0, 1, 2] if normal @ outward > 0 else [0, 2, 1]
    normal = normal / np.linalg.norm(normal) * (1 if normal @ outward > 0 else -1)
    part.add(corners, [order], normals=np.tile(normal, (3, 1)), colors=np.tile(color, (3, 1)))


def _triangles(faces):
    """Faces of three and four corners as triangles."""
    return np.array([triangle for face in faces for triangle in ([face[:3]] if len(face) == 3 else [face[:3], [face[0], face[2], face[3]]])])


# ---------------------------------------------------------------- images

def _render_pixels(path):
    """Renders the scene and returns its linear pixels at the atlas's size, bottom row first, their colour times their alpha."""
    scene = bpy.context.scene
    scene.render.filepath = f"{path}.exr"
    bpy.ops.render.render(write_still=True)
    image = bpy.data.images.load(scene.render.filepath)
    pixels = np.empty((ATLAS, OVERSAMPLE, ATLAS, OVERSAMPLE, 4), np.float32)
    image.pixels.foreach_get(pixels.ravel())
    bpy.data.images.remove(image)
    os.remove(scene.render.filepath)
    return pixels.mean((1, 3))


def _bleed(colors, solid, steps=24):
    """Spreads the colours at the edge of the solid pixels outward, so smaller copies don't pull in the empty background."""
    colors = np.where(solid[..., None], colors, 0)
    known = solid.astype(np.float32)
    for _ in range(steps):
        total, weight = np.zeros_like(colors), np.zeros_like(known)
        for axis, shift in ((0, 1), (0, -1), (1, 1), (1, -1)):
            total += np.roll(colors * known[..., None], shift, axis)
            weight += np.roll(known, shift, axis)
        fill = (known == 0) & (weight > 0)
        colors[fill] = total[fill] / weight[fill][:, None]
        known[fill] = 1
    colors[known == 0] = colors[solid].mean(0)
    return colors


def _save_png(path, pixels):
    """Writes display-ready pixels, bottom row first, as an 8-bit PNG."""
    height, width, _ = pixels.shape
    image = bpy.data.images.new("out", width, height, alpha=True)
    image.alpha_mode = "CHANNEL_PACKED"
    image.pixels.foreach_set(np.clip(pixels, 0, 1).astype(np.float32).ravel())
    image.filepath_raw, image.file_format = path, "PNG"
    image.save()
    bpy.data.images.remove(image)


def _to_srgb(x):
    """Linear light to sRGB."""
    x = np.clip(x, 0, 1)
    return np.where(x <= 0.0031308, x * 12.92, 1.055 * x ** (1 / 2.4) - 0.055)


def _parse_args():
    """The command line after Blender's `--`."""
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    p = argparse.ArgumentParser()
    p.add_argument("--out", required=True)
    return p.parse_args(argv)


if __name__ == "__main__":
    main()
