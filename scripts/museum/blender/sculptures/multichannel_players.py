"""Pairs and Home Theaters as One: a left and a right floor-standing speaker joined by a glowing bar and ring into one
floating player orb, over a small subwoofer cube, behind a plaque that spells the layout: L, SUB, R.

Parts the browser can animate: orb, ring and link (the glowing bar from tower to tower through the orb). Glowing parts
are unbaked, so their meshes carry the `_unbaked` suffix.
"""
import math

from . import parts

EXHIBIT_ID = "multichannel-players"
_P = EXHIBIT_ID + "_"

GLOW = [1.0, 0.7, 0.4]
TOWER = {"w": 0.2, "h": 1.1, "d": 0.3, "spread": 0.8}
SUB = {"size": 0.3, "woofer": 0.11, "feet": 0.015}
ORB = {"z": 0.72, "radius": 0.13, "ring": 0.3, "tube": 0.011, "bar": 0.008}
PLAQUE = {"h": 0.075, "t": 0.016, "letters": 0.034}
# How far the speakers sit back from the middle of the top, to leave the plaque room in front.
SET_BACK = 0.04


def build(kit, spec):
    """The towers left and right, the sub between them under the orb, and the plaque along the front edge."""
    x = min(TOWER["spread"], kit.width / 2 - TOWER["w"] / 2 - 0.05)
    for side, name in ((-1, "left"), (1, "right")):
        parts.tower(kit.at(side * x, SET_BACK, 0), TOWER["w"], TOWER["h"], TOWER["d"], name=f"tower_{name}")
    _sub(kit.at(0, SET_BACK, 0))
    _orb(kit.at(0, SET_BACK, 0), x - TOWER["w"] / 2)
    _plaque(kit, x)
    kit.lamp((0, SET_BACK - 0.28, ORB["z"]), 3.0, GLOW, radius=0.1)


def _sub(kit):
    """A walnut subwoofer cube with a front woofer, on four small aluminium feet."""
    s, foot = SUB["size"], SUB["feet"]
    for fx in (-1, 1):
        for fy in (-1, 1):
            kit.lathe("sub", (fx * (s / 2 - 0.04), fy * (s / 2 - 0.04), 0),
                      [(0, 0), (0.014, 0), (0.016, 0.003), (0.016, foot)], "aluminium", segs=20)
    parts.speaker(kit.at(0, 0, foot), s, s, s, [(0.0, s / 2, SUB["woofer"])], name="sub")


def _orb(kit, inner):
    """The glowing orb over the sub inside its upright ring, on a glowing bar that runs into both towers' inner
    sides (`inner` out from the middle) through aluminium collars."""
    z, r = ORB["z"], ORB["radius"]
    steps = 24
    kit.lathe("orb", (0, 0, z - r), [(r * math.sin(math.pi * i / steps), r * (1 - math.cos(math.pi * i / steps)))
                                     for i in range(steps + 1)], _P + "orb", segs=48)
    ring = [(ORB["ring"] * math.cos(2 * math.pi * i / 64), 0, z + ORB["ring"] * math.sin(2 * math.pi * i / 64))
            for i in range(64)]
    kit.tube("ring", ring, ORB["tube"], _P + "glow", closed=True, up=(0, 1, 0), segs=12)
    kit.tube("link", [(-inner + 0.004, 0, z), (inner - 0.004, 0, z)], ORB["bar"], _P + "glow", segs=12)
    for side in (-1, 1):
        kit.lathe("collars", (side * inner, 0, z), [(0, 0), (0.024, 0), (0.024, 0.006), (0.02, 0.01), (0.011, 0.01),
                                                    (0.011, 0.016), (0, 0.016)], "aluminium",
                  axis=(-side, 0, 0), segs=32)


def _plaque(kit, x):
    """A low gloss-black plaque along the front edge with brass letters under each channel."""
    y = -kit.depth / 2 + 0.03
    h, t = PLAQUE["h"], PLAQUE["t"]
    kit.bevel_box("plaque", (-x - 0.16, y, 0), (x + 0.16, y + t, h), "lacquer_black", width=0.003, segs=2)
    for text, cx in (("L", -x), ("SUB", 0.0), ("R", x)):
        kit.text("plaque", text, (cx, y, h / 2), PLAQUE["letters"], "brass", depth=0.003)
