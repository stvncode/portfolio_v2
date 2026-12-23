"""Sendspin Bridges: four speakers of different makes, each on a white plinth inside its own light ring, stand round a
brushed-steel bridge arch. Glowing sound-wave arcs leave every speaker for the arch, whose soffit is lit.

Parts the browser can animate: ring_cylinder, ring_dome, ring_soundbar and ring_puck (the light rings), wave_1 to
wave_3 (one step of arcs across all four speakers each, innermost first) and arch_light (the soffit's light slot).
Glowing parts are unbaked, so their meshes carry the `_unbaked` suffix.
"""
import math

from . import parts

EXHIBIT_ID = "sendspin-bridges"
_P = EXHIBIT_ID + "_"

# Linear glow colours: one per speaker for its ring and arcs, and the arch's.
GLOW = {
    "cylinder": [0.04, 0.45, 1.0],
    "dome": [0.42, 0.2, 1.0],
    "soundbar": [1.0, 0.42, 0.06],
    "puck": [1.0, 0.14, 0.2],
    "arch": [1.0, 0.86, 0.68],
}

# Centreline half-span and rise of the elliptical arch; thickness and depth taper from foot to crown; the light slot
# in its soffit is `slot` wide and recessed `recess`.
ARCH = {"half_span": 0.84, "rise": 2.3, "plate": 0.02, "thick": (0.17, 0.12), "deep": (0.26, 0.18), "slot": 0.07,
        "recess": 0.012, "segs": 48}
PLINTH_H = 0.55
# Height of the arcs' centre above the dais: about every speaker's middle.
WAVE_Z = 0.62
# Radius and half-angle of each step of arcs, innermost first.
WAVES = [(0.34, 40), (0.55, 34), (0.76, 29)]
NEON_R = 0.011
# Speakers by plinth angle round the arch (degrees from local +x): plinth footprint and light-ring outline.
SPEAKERS = [
    ("cylinder", 225, (0.42, 0.42), (0.0, 0.14)),
    ("dome", 315, (0.42, 0.42), (0.0, 0.14)),
    ("soundbar", 45, (0.86, 0.34), (0.28, 0.1)),
    ("puck", 135, (0.42, 0.42), (0.0, 0.14)),
]


def build(kit, spec):
    """The arch on the dais's centre, and the four speakers on plinths on its diagonals, facing it."""
    _arch(kit)
    reach = min(1.55, min(kit.width, kit.depth) / 2 - 0.6)
    for name, angle, (w, d), ring in SPEAKERS:
        a = math.radians(angle)
        sk = kit.at(reach * math.cos(a), reach * math.sin(a), 0, angle - 90)
        top = parts.pedestal(sk, w, d, PLINTH_H, style="lacquer", name="plinths")
        _SHAPES[name](sk.at(0, 0, top), f"speaker_{name}")
        sk.tube(f"ring_{name}", _stadium(*ring, top + NEON_R), NEON_R, _P + "glow_" + name, closed=True, segs=12)
        sk.lamp((0, -ring[1] - 0.04, top + 0.08), 0.6, GLOW[name], radius=0.06)
        _waves(sk, name)
    kit.lamp((0, 0, ARCH["plate"] + ARCH["rise"] - 0.4), 20, GLOW["arch"], radius=0.2)


def _arch(kit):
    """The tapered elliptical steel arch on two bolted foot plates, a light slot let into its soffit."""
    a, rise, z0 = ARCH["half_span"], ARCH["rise"], ARCH["plate"]
    (t0, t1), (d0, d1), slot, recess = ARCH["thick"], ARCH["deep"], ARCH["slot"], ARCH["recess"]
    rings, normals = [], []
    for i in range(ARCH["segs"] + 1):
        t = math.pi * i / ARCH["segs"]
        s = math.sin(t)
        cx, cz = a * math.cos(t), z0 + rise * s
        nx, nz = rise * math.cos(t), a * s
        k = math.hypot(nx, nz)
        nx, nz = nx / k, nz / k
        th, dp = t0 + (t1 - t0) * s, d0 + (d1 - d0) * s

        def at(off, y):
            return (cx + nx * off, y, cz + nz * off)

        rings.append([at(th / 2, -dp / 2), at(th / 2, dp / 2), at(-th / 2, dp / 2), at(-th / 2, slot / 2),
                      at(-th / 2 + recess, slot / 2), at(-th / 2 + recess, -slot / 2), at(-th / 2, -slot / 2),
                      at(-th / 2, -dp / 2)])
        normals.append((nx, nz))
    for i in range(len(rings) - 1):
        nx, nz = (normals[i][0] + normals[i + 1][0]) / 2, (normals[i][1] + normals[i + 1][1]) / 2
        out, inward = (nx, 0, nz), (-nx, 0, -nz)
        facing = [out, (0, 1, 0), inward, (0, -1, 0), inward, (0, 1, 0), inward, (0, -1, 0)]
        for j in range(8):
            quad = [rings[i][j], rings[i + 1][j], rings[i + 1][(j + 1) % 8], rings[i][(j + 1) % 8]]
            if j == 4:
                kit.face("arch_light", quad, _P + "glow_arch", inward)
            else:
                kit.face("arch", quad, _P + "steel", facing[j])
    for sx in (-1, 1):
        x = sx * a
        kit.bevel_box("arch", (x - 0.16, -0.2, 0), (x + 0.16, 0.2, z0), _P + "steel", width=0.004, segs=2)
        for bx in (-0.115, 0.115):
            for by in (-0.15, 0.15):
                kit.lathe("arch", (x + bx, by, z0), [(0, 0), (0.011, 0), (0.011, 0.007), (0.008, 0.009), (0, 0.009)],
                          _P + "steel", segs=6)


def _waves(sk, name):
    """Three glowing arcs from the speaker toward the arch, each on a slender steel stem from the dais."""
    for step, (r, half) in enumerate(WAVES, start=1):
        pts = [(0, -r * math.cos(math.radians(a)), WAVE_Z + r * math.sin(math.radians(a)))
               for a in (-half + 2 * half * i / 16 for i in range(17))]
        sk.tube(f"wave_{step}", pts, NEON_R, _P + "glow_" + name, up=(1, 0, 0), segs=12)
        sk.tube("stems", [(0, -r, 0), (0, -r, WAVE_Z - NEON_R * 0.5)], 0.004, _P + "steel", up=(1, 0, 0), segs=12)


def _cylinder(kit, name):
    """A tall cylindrical smart speaker: knit sleeve, dark metal crown, gloss-black top."""
    r, h = 0.052, 0.235
    kit.lathe(name, (0, 0, 0), [(0, 0), (0.044, 0), (0.049, 0.002), (r, 0.008)], "rubber", segs=40)
    kit.lathe(name, (0, 0, 0), [(r, 0.008), (r, 0.19)], _P + "charcoal_knit", segs=40)
    kit.lathe(name, (0, 0, 0), [(r, 0.19), (r, 0.227), (0.0505, 0.2325), (0.047, h)], "black_metal", segs=40)
    kit.lathe(name, (0, 0, 0), [(0.047, h), (0, h)], "lacquer_black", segs=40)


def _dome(kit, name):
    """A knit-covered dome speaker with a gloss-black touch top."""
    radius, zc, top = 0.075, 0.03, 0.098
    lo, hi = math.asin((0.003 - zc) / radius), math.asin((top - zc) / radius)
    kit.lathe(name, (0, 0, 0), [(0, 0), (0.062, 0), (radius * math.cos(lo), 0.003)], "rubber", segs=40)
    shell = [(radius * math.cos(lo + (hi - lo) * i / 14), zc + radius * math.sin(lo + (hi - lo) * i / 14))
             for i in range(15)]
    kit.lathe(name, (0, 0, 0), shell, _P + "blue_knit", segs=40)
    kit.lathe(name, (0, 0, 0), [shell[-1], (0, top)], "lacquer_black", segs=40)


def _puck(kit, name):
    """A small knit-topped puck speaker on a silicone base."""
    kit.lathe(name, (0, 0, 0), [(0, 0), (0.041, 0), (0.0465, 0.003), (0.049, 0.009), (0.049, 0.012)],
              _P + "coral_silicone", segs=40)
    kit.lathe(name, (0, 0, 0), [(0.049, 0.012), (0.0487, 0.02), (0.0465, 0.029), (0.041, 0.0355), (0.031, 0.04),
                                (0.017, 0.042), (0, 0.0425)], _P + "coral_knit", segs=40)


def _soundbar(kit, name):
    """A compact white soundbar on two rubber feet: rounded shell, a grille across its front, a touch panel on top."""
    w, d, h, foot = 0.56, 0.1, 0.07, 0.004
    kit.bevel_box(name, (-w / 2, -d / 2, foot), (w / 2, d / 2, foot + h), _P + "white_shell", width=0.012, segs=3)
    kit.bevel_box(name, (-w / 2 + 0.014, -d / 2 - 0.0012, foot + 0.016), (w / 2 - 0.014, -d / 2 + 0.004,
                                                                         foot + h - 0.016),
                  _P + "white_grille", width=0.002, segs=1)
    kit.box(name, (-0.04, -0.016, foot + h), (0.04, 0.012, foot + h + 0.0006), "lacquer_black", skip=("-z",))
    for x in (-0.2, 0.2):
        kit.box(name, (x - 0.02, -0.035, 0), (x + 0.02, 0.035, foot), "rubber", skip=("-z", "+z"))


_SHAPES = {"cylinder": _cylinder, "dome": _dome, "soundbar": _soundbar, "puck": _puck}


def _stadium(half, radius, z, segs=32):
    """A closed outline at height z: straight sides `half` either side of the middle with round ends, a circle when
    `half` is 0."""
    if not half:
        return [(radius * math.cos(2 * math.pi * i / (2 * segs)), radius * math.sin(2 * math.pi * i / (2 * segs)), z)
                for i in range(2 * segs)]
    pts = []
    for cx, a0 in ((half, -90), (-half, 90)):
        pts += [(cx + radius * math.cos(math.radians(a0 + 180 * i / segs)),
                 radius * math.sin(math.radians(a0 + 180 * i / segs)), z) for i in range(segs + 1)]
    return pts
