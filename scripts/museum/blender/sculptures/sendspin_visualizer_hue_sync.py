"""Lights That Dance to Your Music: a dim, round listening alcove to step into. Walnut fins line its curved wall, a ring
of pendant bulbs hangs from its canopy, a spectrum analyser floats on the back wall and a small screen beside it shows
the album art whose colours tint the bulbs.

Animatable parts: bulb_00..bulb_11 (one glowing globe each), bar_00..bar_15 (the lit segments of each analyser band,
standing on their lowest segment) and art (the album art on the screen).
"""
import math

EXHIBIT_ID = "sendspin-visualizer-hue-sync"
_P = EXHIBIT_ID + "_"

# The album art's palette, which also tints the bulbs and the analyser (linear RGB).
PALETTE = {"magenta": [0.85, 0.05, 0.3], "amber": [1.0, 0.4, 0.05], "teal": [0.03, 0.6, 0.52],
           "violet": [0.3, 0.1, 0.85]}

CENTRE = (0.0, 0.08)
# Inner fin faces, inner and outer felt faces, outer fin faces; the opening spans these angles (degrees from +x).
R_FIN, R_IN, R_OUT, R_SKIN = 1.56, 1.66, 1.76, 1.86
OPENING = (210.0, 330.0)
FOOT, WALL_TOP, CANOPY_TOP = 0.06, 2.52, 2.66
BULBS, RING = 12, 1.0
ANALYSER = {"angle": 128.0, "dist": 1.34, "half": 0.72, "z": (0.9, 2.0), "bands": 16, "rows": 24}
LEVELS = (18, 21, 22, 20, 17, 18, 15, 16, 13, 14, 11, 12, 9, 10, 7, 5)
SCREEN = {"angle": 60.0, "dist": 1.45, "half": 0.33, "z": 1.48}


def build(kit, spec):
    _shell(kit)
    _fins(kit)
    _canopy(kit)
    _bulbs(kit)
    _analyser(_facing(kit, ANALYSER["angle"], ANALYSER["dist"]))
    _screen(_facing(kit, SCREEN["angle"], SCREEN["dist"]))


def _shell(kit):
    """The curved wall: a dark felt core with walnut ends, floating on a recessed black foot."""
    a0, a1 = OPENING[1] - 360, OPENING[0]
    angles = [a0 + (a1 - a0) * i / 48 for i in range(49)]
    for t0, t1 in zip(angles, angles[1:]):
        out = _radial((t0 + t1) / 2)
        for r, mat, sign, z0, z1 in ((R_OUT, _P + "felt", 1, FOOT, WALL_TOP), (R_IN, _P + "felt", -1, FOOT, WALL_TOP),
                                     (R_OUT - 0.03, "satin_black", 1, 0.0, FOOT),
                                     (R_IN + 0.03, "satin_black", -1, 0.0, FOOT)):
            p, q = _polar(r, t0), _polar(r, t1)
            kit.face("wall", [(*p, z0), (*q, z0), (*q, z1), (*p, z1)], mat, (sign * out[0], sign * out[1], 0))
        kit.face("wall", [(*_polar(R_IN, t0), FOOT), (*_polar(R_OUT, t0), FOOT), (*_polar(R_OUT, t1), FOOT),
                          (*_polar(R_IN, t1), FOOT)], _P + "felt", (0, 0, -1))
    for a, sign in ((a0, -1), (a1, 1)):
        t = math.radians(a)
        along = (-math.sin(t) * sign, math.cos(t) * sign, 0)
        kit.face("wall", [(*_polar(R_IN + 0.03, a), 0), (*_polar(R_OUT - 0.03, a), 0),
                          (*_polar(R_OUT - 0.03, a), FOOT), (*_polar(R_IN + 0.03, a), FOOT)], "satin_black", along)
        half = (R_SKIN - R_FIN) / 2
        _facing(kit, a, R_FIN + half).bevel_box("wall", (-0.035, -half, FOOT), (0.035, half, WALL_TOP), "walnut",
                                                width=0.006, segs=2)


def _fins(kit):
    """Vertical fins every 4 degrees in front of the felt: smoked walnut inside, walnut outside."""
    a0, a1 = OPENING[1] - 360, OPENING[0]
    depth = R_IN - 0.005 - R_FIN
    a = a0 + 2
    while a < a1:
        f = _facing(kit, a, R_FIN + depth / 2)
        f.box("fins", (-0.018, -depth / 2, FOOT), (0.018, depth / 2, WALL_TOP), "door", skip=("+y", "+z"))
        f = _facing(kit, a, R_SKIN - depth / 2)
        f.box("fins", (-0.02, -depth / 2, FOOT), (0.02, depth / 2, WALL_TOP), "walnut", skip=("-y", "+z"))
        a += 4


def _canopy(kit):
    """The round canopy the bulbs hang from: felt underneath, a walnut fascia with a brass bead below it."""
    r = R_SKIN + 0.02
    base = (*CENTRE, 0)
    kit.lathe("canopy", base, [(0.0, WALL_TOP), (r, WALL_TOP)], _P + "felt", segs=64)
    kit.lathe("canopy", base, [(r, WALL_TOP), (r, CANOPY_TOP)], "walnut", segs=64)
    kit.lathe("canopy", base, [(r, CANOPY_TOP), (0.0, CANOPY_TOP)], "walnut", segs=64)
    ring = [(*_polar(r + 0.002, 360 * i / 64), WALL_TOP + 0.006) for i in range(64)]
    kit.tube("canopy", ring, 0.008, "brass", closed=True, segs=8)


def _bulbs(kit):
    """A ring of globe bulbs on fabric cords and brass sockets, at three drops, cycling through the palette."""
    colours = list(PALETTE)
    for i in range(BULBS):
        x, y = _polar(RING, 105 + 360 * i / BULBS)
        z = WALL_TOP - (0.38, 0.5, 0.62)[i % 3]
        colour = colours[i % len(colours)]
        kit.lathe("pendants", (x, y, WALL_TOP - 0.03), [(0.03, 0.0), (0.04, 0.022), (0.04, 0.03)], "brass", segs=20)
        kit.lathe("pendants", (x, y, WALL_TOP - 0.03), [(0.0, 0.0), (0.03, 0.0)], "brass", segs=20)
        kit.tube("pendants", [(x, y, WALL_TOP - 0.03), (x, y, z + 0.13)], 0.0035, "rubber", up=(1, 0, 0), segs=8)
        kit.lathe("pendants", (x, y, z + 0.06), [(0.017, 0.0), (0.022, 0.008), (0.022, 0.06), (0.012, 0.07),
                                                 (0.0, 0.07)], "brass", segs=20)
        globe = [(0.06 * math.cos(t), 0.06 * math.sin(t)) for t in (math.radians(-90 + 13 * k) for k in range(12))]
        kit.lathe(f"bulb_{i:02d}", (x, y, z), globe + [(0.018, 0.063), (0.018, 0.075)], _P + "bulb_" + colour,
                  segs=20)
        # Just under the globe: inside it the opaque glass would shadow the lamp.
        kit.lamp((x, y, z - 0.075), 18, PALETTE[colour], 0.015)


def _analyser(f):
    """A floating black panel of LED bands, frozen mid-beat: dim segments everywhere, the lit ones (and a peak
    marker) in the palette over them. In its own frame: the back on y = 0, facing -y."""
    A = ANALYSER
    half, (z0, z1) = A["half"], A["z"]
    f.bevel_box("analyser", (-half, -0.05, z0), (half, 0, z1), "lacquer_black", width=0.012, segs=2)
    pitch_x = (2 * half - 0.12) / A["bands"]
    pitch_z = (z1 - z0 - 0.12) / A["rows"]
    w, h = pitch_x * 0.72, pitch_z * 0.78
    for band, level in enumerate(LEVELS):
        x = -half + 0.06 + pitch_x * (band + 0.5)
        peak = min(level + 2, A["rows"] - 1)
        for row in range(A["rows"]):
            z = z0 + 0.06 + pitch_z * row
            f.box("analyser", (x - w / 2, -0.054, z), (x + w / 2, -0.05, z + h), _P + "led_off", skip=("+y",))
            if row < level or row == peak:
                colour = "teal" if row < 12 else "amber" if row < 18 else "magenta"
                f.box(f"bar_{band:02d}", (x - w / 2 - 0.0005, -0.0565, z - 0.0005), (x + w / 2 + 0.0005, -0.05,
                                                                                        z + h + 0.0005),
                      _P + "glow_" + colour, skip=("+y",))
    f.lamp((0, -0.4, (z0 + z1) / 2), 25, (0.6, 0.55, 0.45), 0.4)
    f.lamp((0, 0.09, (z0 + z1) / 2), 12, PALETTE["teal"], 0.2)


def _screen(f):
    """A slim floating screen showing the album art: a sun setting into banded water. In its own frame, facing -y."""
    s, zc = SCREEN["half"], SCREEN["z"]
    f.bevel_box("screen", (-s, -0.03, zc - s), (s, 0, zc + s), "satin_black", width=0.006, segs=2)
    a = s - 0.025
    f.face("art", [(-a, -0.031, zc - a), (a, -0.031, zc - a), (a, -0.031, zc + a), (-a, -0.031, zc + a)],
           _P + "art_ground", (0, -1, 0))
    sun = [(0.15 * math.cos(t), -0.032, zc + 0.04 + 0.15 * math.sin(t)) for t in
           (2 * math.pi * k / 40 for k in range(40))]
    f.face("art", sun, _P + "glow_amber", (0, -1, 0))
    top = zc - 0.05
    for k, (hgt, colour) in enumerate(((0.05, "magenta"), (0.045, "violet"), (0.04, "magenta"), (0.035, "teal"),
                                       (0.03, "violet"), (0.03, "teal"))):
        lo = max(top - hgt, zc - a)
        f.face("art", [(-a, -0.033, lo), (a, -0.033, lo), (a, -0.033, top), (-a, -0.033, top)],
               _P + "glow_" + colour, (0, -1, 0))
        top = lo - 0.012 - 0.004 * k
        if top <= zc - a:
            break
    f.lamp((0, -0.3, zc), 8, PALETTE["magenta"], 0.2)


def _facing(kit, angle, r):
    """The kit's frame moved onto the alcove's circle at `angle` degrees and radius r, turned so -y faces the centre."""
    x, y = _polar(r, angle)
    return kit.at(x, y, 0, angle - 90)


def _polar(r, angle):
    """A point at radius r and `angle` degrees round the alcove centre."""
    t = math.radians(angle)
    return CENTRE[0] + r * math.cos(t), CENTRE[1] + r * math.sin(t)


def _radial(angle):
    """The outward unit direction at `angle` degrees."""
    t = math.radians(angle)
    return math.cos(t), math.sin(t)
