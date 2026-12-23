"""The toolkit a sculpture is built with: piece-local coordinates, parts, materials, shapes, lamps, lettering and
models.

Piece-local frame: the origin is the middle of the free top the piece stands on, z is up and -y faces the visitors'
main approach. Points and directions are (x, y, z) tuples in metres.

Shapes take a part and a material. The part is a name or a builder from Kit.part; the material is an id or a material
from Kit.mat. With a part name, baked materials go to that part and unbaked ones (metal, glass, glowing) to
`<name>_unbaked`, so a part never mixes the two.
"""
import copy
import math
import os

import bpy
from mathutils import Vector
from mathutils.geometry import tessellate_polygon

UNBAKED = "_unbaked"


def make_material(name, spec, assets, br):
    """A material from a plan material spec (plan.ts Material) that glows when the spec has `emissive` (linear
    [r, g, b]) at `emissiveStrength` (default 1). Glowing materials need bake: false."""
    m = br._material(name, spec, assets)
    if "emissive" in spec:
        if spec.get("bake", True):
            raise ValueError(f"material {name} glows, so it needs bake: false")
        bsdf = m.node_tree.nodes["Principled BSDF"]
        bsdf.inputs["Emission Color"].default_value = (*spec["emissive"], 1)
        bsdf.inputs["Emission Strength"].default_value = spec.get("emissiveStrength", 1.0)
    return m


class Kit:
    """Builds one sculpture from its plan spec into build_rooms' Scene.

    width and depth are the free top along the piece's own x and y (the spec's size, before turning), and max_height
    is how far above it the piece may rise.
    """

    def __init__(self, scene, mats, spec, br, assets):
        self.scene, self.mats, self.spec, self.br, self.assets = scene, mats, spec, br, assets
        self.origin = Vector((spec["center"][0], spec["center"][1], spec["base"]))
        self.heading = math.radians(spec["heading"])
        self.width, self.depth = spec["size"]
        self.max_height = spec["maxHeight"]
        self._parts = {}

    def place(self, x, y, z):
        """A piece-local point in the world."""
        c, s = math.cos(self.heading), math.sin(self.heading)
        return Vector((self.origin.x + x * c - y * s, self.origin.y + x * s + y * c, self.origin.z + z))

    def turn(self, x, y, z):
        """A piece-local direction in the world."""
        c, s = math.cos(self.heading), math.sin(self.heading)
        return Vector((x * c - y * s, x * s + y * c, z))

    def at(self, x, y, z, rot=0.0):
        """This kit with its frame moved to local (x, y, z) and turned `rot` degrees about z, to place a part there."""
        kit = copy.copy(self)
        kit.origin, kit.heading = self.place(x, y, z), self.heading + math.radians(rot)
        return kit

    def part(self, name, baked=True):
        """The mesh builder for the piece's part `name`. A part holds only baked materials (stone, wood, paint, vinyl)
        or only unbaked ones (metal, glass, glowing), as `baked` says. The mesh is named
        `<room>_sculpture_<id>_<name>` and tagged with the exhibit."""
        b = self.scene.part(self.spec["room"], f"sculpture_{self.spec['id']}_{name}", exhibit=self.spec["id"])
        if self._parts.setdefault(b.name, (b, baked))[1] != baked:
            raise ValueError(f"{b.name} is asked for both baked and unbaked")
        return b

    def mat(self, id):
        """The plan material `id`."""
        if id not in self.mats:
            raise KeyError(f"sculpture {self.spec['id']}: no material {id!r}; known: {', '.join(sorted(self.mats))}")
        return self.mats[id]

    def box(self, part, lo, hi, mat, skip=()):
        """A box between two local corners, leaving out the faces named in `skip` ("-x", "+z", ...)."""
        b, m = self._resolve(part, mat)
        self.br._cuboid(b, self._at, lo, hi, m, skip)

    def bevel_box(self, part, lo, hi, mat, width=0.004, segs=2):
        """A box between two local corners with its edges rounded `width` wide."""
        b, m = self._resolve(part, mat)
        self.br._bevel_box(b, self._at, lo, hi, m, width, segs)

    def bar(self, part, p, q, up, w, d, mat):
        """A rectangular bar from p to q, `w` wide across and `d` deep along `up`."""
        b, m = self._resolve(part, mat)
        self.br._bar(b, self._at(p), self._at(q), self.turn(*up), w, d, m)

    def lathe(self, part, base, profile, mat, axis=(0, 0, 1), segs=32):
        """Revolves an (r, h) profile round `axis` through `base`. Walk the profile with the outside on its right, as
        for the rooms' lathe: (0, 0) -> (r, 0) -> (r, h) is a post's foot and side."""
        b, m = self._resolve(part, mat)
        a = self.turn(*axis).normalized()
        u = a.orthogonal().normalized()
        v = a.cross(u)
        o = self._at(base)
        group = next(self.br._weld_groups)
        for i in range(segs):
            t0, t1 = 2 * math.pi * i / segs, 2 * math.pi * (i + 1) / segs
            d0, d1 = u * math.cos(t0) + v * math.sin(t0), u * math.cos(t1) + v * math.sin(t1)
            dm = (d0 + d1).normalized()
            for (r0, h0), (r1, h1) in zip(profile, profile[1:]):
                pts = [o + d0 * r0 + a * h0, o + d1 * r0 + a * h0, o + d1 * r1 + a * h1, o + d0 * r1 + a * h1]
                b.face(pts, m, normal=dm * (h1 - h0) - a * (r1 - r0), group=group)

    def sweep(self, part, path, closed, profile, up, mat, side=None, hint=None, caps=False):
        """Sweeps a 2D profile (u out from the path, v along `up`) along a local path with mitred joints, as the rooms'
        mouldings are. `side` (1 or -1) or the direction `hint` picks which side of the path u points to."""
        b, m = self._resolve(part, mat)
        self.br._sweep(b, [self._at(p) for p in path], closed, profile, self.turn(*up), m, side=side,
                       hint=self.turn(*hint) if hint else None, caps=caps)

    def tube(self, part, path, radius, mat, closed=False, up=(0, 0, 1), segs=12):
        """A round tube along a local path, capped when open: cables, rings, arms. `up` must not lie along the path."""
        self.sweep(part, path, closed, self.br._circle(radius, segs), up, mat, side=1, caps=not closed)

    def face(self, part, pts, mat, normal):
        """A flat polygon through local points, facing the local direction `normal`."""
        b, m = self._resolve(part, mat)
        b.face([self._at(p) for p in pts], m, normal=self.turn(*normal))

    def plate(self, part, outline, holes, mat, normal):
        """A flat polygon with holes: an outline and hole loops of local points in one plane, facing `normal`."""
        b, m = self._resolve(part, mat)
        loops = [[self._at(p) for p in loop] for loop in [outline, *holes]]
        flat = [p for loop in loops for p in loop]
        group = next(self.br._weld_groups)
        n = self.turn(*normal)
        for tri in tessellate_polygon(loops):
            b.face([flat[i] for i in tri], m, normal=n, group=group)

    def text(self, part, text, center, height, mat, depth=0.003):
        """Raised letters in Blender's bundled Inter, `height` tall overall and `depth` proud of the plane through local
        `center`, facing -y."""
        b, m = self._resolve(part, mat)
        cu = bpy.data.curves.new("sculpture_text", "FONT")
        cu.body = text
        font = bpy.utils.system_resource("DATAFILES", path="fonts/Inter.woff2")
        cu.font = bpy.data.fonts.load(font if font and os.path.exists(font) else "<builtin>", check_existing=True)
        cu.extrude = depth / 2
        ob = bpy.data.objects.new("sculpture_text", cu)
        bpy.context.scene.collection.objects.link(ob)
        me = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get()))
        bpy.data.objects.remove(ob)
        bpy.data.curves.remove(cu)
        xs, ys = [v.co.x for v in me.vertices], [v.co.y for v in me.vertices]
        k = height / (max(ys) - min(ys))
        mx, my = (max(xs) + min(xs)) / 2, (max(ys) + min(ys)) / 2
        cx, cy, cz = center
        group = next(self.br._weld_groups)
        for p in me.polygons:
            co = [me.vertices[i].co for i in p.vertices]
            pts = [(cx + (c.x - mx) * k, cy - c.z - depth / 2, cz + (c.y - my) * k) for c in co]
            b.face([self._at(q) for q in pts], m, normal=self.turn(p.normal.x, -p.normal.z, p.normal.y), group=group)
        bpy.data.meshes.remove(me)

    def lamp(self, local_pos, watts, color, radius=0.05):
        """A point light for a part that glows: it lights the bake and the previews, not the browser."""
        ld = bpy.data.lights.new(f"sculpture_{self.spec['id']}_lamp", "POINT")
        ld.energy, ld.color, ld.shadow_soft_size = watts, color, radius
        ob = bpy.data.objects.new(ld.name, ld)
        ob.location = self._at(local_pos)
        ob.visible_camera = False
        bpy.context.scene.collection.objects.link(ob)
        return ob

    def model(self, asset, pos=(0, 0, 0), rot=0.0, scale=1.0):
        """A Poly Haven model from the asset cache, its bounds' bottom centre at local `pos`, turned `rot` degrees and
        scaled. It casts shadows in the bake and ships in the room's props GLB. Returns its objects."""
        pr = {"asset": asset, "pos": self._at(pos), "rot": math.degrees(self.heading) + rot, "scale": scale}
        objs = self.br._import_model(pr, self.spec["room"])
        for o in objs:
            o["exhibit"] = self.spec["id"]
        return objs

    def finish(self):
        """Raises if a part holds a material whose bake flag differs from the part's."""
        for b, baked in self._parts.values():
            wrong = [m.name for m in b.mats if bool(m["bake"]) != baked]
            if wrong:
                raise ValueError(f"{b.name} is {'baked' if baked else 'unbaked'} but holds {', '.join(wrong)}")

    def _resolve(self, part, mat):
        """The builder and material a shape call names."""
        m = self.mat(mat) if isinstance(mat, str) else mat
        if isinstance(part, str):
            baked = bool(m["bake"])
            part = self.part(part if baked else part + UNBAKED, baked)
        return part, m

    def _at(self, p):
        """`place` for a point tuple."""
        return self.place(*p)
