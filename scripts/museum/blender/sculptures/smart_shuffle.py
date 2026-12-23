"""Smart Shuffle: a jukebox-style shuffler. Four stacks of coloured vinyl (two albums, two playlists) feed chutes into
one glowing funnel on top of a walnut jukebox, whose turntable plays the record it was handed; played records ride a
conveyor round to the back of the line.

Animatable parts: turntable_record (the record playing), belt_records (the records riding the conveyor), drop (the
record falling into the funnel) and chute_records (the record sliding down a chute).
"""
import math

from . import parts

EXHIBIT_ID = "smart-shuffle"
_P = EXHIBIT_ID + "_"

# The sources, each with its own coloured vinyl: albums on the left, playlists on the right.
SOURCES = ("album_red", "album_blue", "playlist_amber", "playlist_teal")

LP_R = parts.LP["radius"]
# Jukebox cabinet: half width (also the arch radius), front, back, foot height and the arch's centre height.
CAB = {"w": 0.55, "front": -0.25, "back": 0.35, "foot": 0.05, "spring": 0.95}
WINDOW = {"w": 0.36, "sill": 0.62, "back": 0.23}
GRILLE = {"w": 0.36, "z": (0.14, 0.5), "depth": 0.03}
# Funnel on the cabinet's crown: axis y, spout foot, neck and rim heights, neck and rim radii.
FUNNEL = {"y": 0.05, "foot": 1.42, "neck": 1.56, "rim": 1.8, "r_neck": 0.17, "r_rim": 0.33}
STACK_H = 0.18
# (x, y, height of the stack's foot, source, tag) per stack: front stacks low, back stacks higher.
STACKS = ((-0.72, -0.18, 2.02, "album_red", "ALBUM"), (-0.92, 0.2, 2.14, "album_blue", "ALBUM"),
          (0.72, -0.18, 2.02, "playlist_amber", "PLAYLIST"), (0.92, 0.2, 2.14, "playlist_teal", "PLAYLIST"))
TAG_Z = 1.15
# Conveyor: centre y, half the straight run, end radius, belt half width and belt top height.
BELT = {"y": 0.05, "half": 0.6, "r": 0.47, "w": 0.035, "top": 0.14}
BELT_SPACING = 0.34


def build(kit, spec):
    _cabinet(kit)
    _window(kit)
    _grille(kit)
    _funnel(kit)
    for x, y, foot, source, tag in STACKS:
        _stack(kit, x, y, foot, source, tag)
    _belt(kit)


def _cabinet(kit):
    """The walnut jukebox body with its round-topped front, a chrome bead round the front edge and a glowing tube
    inside it, on a recessed black foot."""
    w, yf, yb, foot = CAB["w"], CAB["front"], CAB["back"], CAB["foot"]
    outline = _arched(w, foot, CAB["spring"])
    for (x0, z0), (x1, z1) in zip(outline, outline[1:]):
        kit.face("cabinet", [(x0, yf, z0), (x1, yf, z1), (x1, yb, z1), (x0, yb, z0)], "walnut", (z0 - z1, 0, x1 - x0))
    kit.face("cabinet", [(x, yb, z) for x, z in outline], "walnut", (0, 1, 0))
    kit.face("cabinet", [(-w, yf, foot), (w, yf, foot), (w, yb, foot), (-w, yb, foot)], "walnut", (0, 0, -1))
    window = [(x, yf, z) for x, z in _arched(WINDOW["w"], WINDOW["sill"], CAB["spring"])]
    gw, (g0, g1) = GRILLE["w"], GRILLE["z"]
    grille = [(-gw, yf, g0), (gw, yf, g0), (gw, yf, g1), (-gw, yf, g1)]
    kit.plate("cabinet", [(x, yf, z) for x, z in outline], [window, grille], "walnut", (0, -1, 0))
    kit.box("cabinet", (-w + 0.04, yf + 0.04, 0), (w - 0.04, yb - 0.04, foot), "satin_black", skip=("-z", "+z"))
    kit.tube("trim", [(x, yf, z) for x, z in outline], 0.012, "chrome", up=(0, 1, 0), segs=10)
    inset = w - 0.075
    tube = [(x, yf - 0.024, z) for x, z in _arched(inset, foot + 0.09, CAB["spring"])]
    kit.tube("arch_glow", tube, 0.02, _P + "tube", up=(0, 1, 0), segs=12)
    for x, z in ((-inset, 0.55), (inset, 0.55), (0.0, CAB["spring"] + inset)):
        kit.lamp((x, yf - 0.1, z), 8, (1.0, 0.55, 0.2), 0.05)


def _window(kit):
    """The round-topped window into the lit cabinet, where a turntable plays the record the funnel handed down."""
    a, sill, yr = WINDOW["w"], WINDOW["sill"], WINDOW["back"]
    yf, spring = CAB["front"], CAB["spring"]
    arch = _arched(a, sill, spring)
    kit.face("cabinet", [(-a, yf, sill), (a, yf, sill), (a, yr, sill), (-a, yr, sill)], "satin_black", (0, 0, 1))
    for (x0, z0), (x1, z1) in zip(arch, arch[1:]):
        kit.face("cabinet", [(x0, yf, z0), (x1, yf, z1), (x1, yr, z1), (x0, yr, z0)], "satin_black",
                 (z1 - z0, 0, x0 - x1))
    kit.face("backlight", [(x, yr, z) for x, z in arch], _P + "backlight", (0, -1, 0))
    kit.lamp((0, yf + 0.12, spring + 0.2), 10, (1.0, 0.75, 0.45), 0.08)
    parts.turntable(kit.at(0, (yf + yr) / 2, sill), grooves=_P + "playlist_teal")


def _grille(kit):
    """The speaker grille under the window: cloth behind a row of chrome bars."""
    gw, (g0, g1), d = GRILLE["w"], GRILLE["z"], GRILLE["depth"]
    yf = CAB["front"]
    for (x0, z0), (x1, z1) in (((-gw, g0), (gw, g0)), ((gw, g0), (gw, g1)), ((gw, g1), (-gw, g1)),
                               ((-gw, g1), (-gw, g0))):
        kit.face("cabinet", [(x0, yf, z0), (x1, yf, z1), (x1, yf + d, z1), (x0, yf + d, z0)], "satin_black",
                 (z0 - z1, 0, x1 - x0))
    kit.face("cabinet", [(-gw, yf + d, g0), (gw, yf + d, g0), (gw, yf + d, g1), (-gw, yf + d, g1)], "grille_cloth",
             (0, -1, 0))
    for i in range(11):
        x = -gw + 2 * gw * (i + 0.5) / 11
        kit.tube("trim", [(x, yf + 0.008, g0), (x, yf + 0.008, g1)], 0.006, "chrome", up=(0, 1, 0), segs=8)


def _funnel(kit):
    """The brass funnel on the crown, glowing inside, with a chrome lip; its spout sinks into the cabinet."""
    F = FUNNEL
    base = (0, F["y"], 0)
    rn, rr = F["r_neck"], F["r_rim"]
    kit.lathe("funnel", base, [(rn, F["foot"]), (rn, F["neck"]), (rr, F["rim"])], "brass", segs=48)
    kit.lathe("funnel", base, [(rr - 0.004, F["rim"]), (rn - 0.004, F["neck"]), (rn - 0.004, F["neck"] - 0.06)],
              _P + "glow", segs=48)
    kit.lathe("funnel", base, [(rn - 0.004, F["neck"] - 0.06), (0.0, F["neck"] - 0.06)], "satin_black", segs=48)
    lip = [(rr * math.cos(t), F["y"] + rr * math.sin(t), F["rim"]) for t in (2 * math.pi * i / 48 for i in range(48))]
    kit.tube("funnel", lip, 0.011, "chrome", closed=True, segs=10)
    kit.lamp((0, F["y"], F["neck"] + 0.08), 35, (1.0, 0.72, 0.42), 0.1)
    # The next record, dropping in edge first.
    tilt = _unit((0.55, -0.35, 0.76))
    centre = (-0.03, F["y"] - 0.02, F["rim"] + 0.07)
    _lp(kit, "drop", centre, tilt, _P + "album_red")


def _stack(kit, x, y, foot, source, tag):
    """One source: a stack of coloured vinyl in a chrome cage on a column, a chute from its dispenser to the funnel
    and a name tag at eye height."""
    F = FUNNEL
    to = _unit((-x, F["y"] - y, 0))
    phi = math.atan2(to[1], to[0])
    kit.lathe("stands", (x, y, 0), [(0.075, 0.0), (0.075, 0.01), (0.024, 0.026), (0.0, 0.026)], "chrome", segs=24)
    kit.tube("stands", [(x, y, 0.02), (x, y, foot - 0.03)], 0.018, "chrome", up=(1, 0, 0), segs=12)
    kit.lathe("stands", (x, y, foot - 0.03), [(0.0, 0.0), (0.178, 0.0), (0.178, 0.03), (0.0, 0.03)], "black_metal",
              segs=40)
    profile = [(LP_R - 0.0015, 0.0)]
    for k in range(9):
        z0, z1 = STACK_H * k / 9, STACK_H * (k + 1) / 9
        profile += [(LP_R, z0 + 0.002), (LP_R, z1 - 0.002), (LP_R - 0.0015, z1)]
    profile.append((parts.LP["label"], STACK_H))
    kit.lathe("stacks", (x, y, foot), profile, _P + source, segs=40)
    kit.lathe("stacks", (x, y, foot), [(parts.LP["label"], STACK_H + 0.0001), (0.0, STACK_H + 0.0001)], "label_paper",
              segs=40)
    top = foot + STACK_H + 0.045
    for k in (1, 3, 5):
        a = phi + math.radians(60 * k)
        kit.tube("stands", [(x + 0.168 * math.cos(a), y + 0.168 * math.sin(a), foot),
                            (x + 0.168 * math.cos(a), y + 0.168 * math.sin(a), top)], 0.006, "chrome", up=(1, 0, 0),
                 segs=8)
    ring = [(x + 0.168 * math.cos(t), y + 0.168 * math.sin(t), top) for t in (2 * math.pi * i / 32 for i in range(32))]
    kit.tube("stands", ring, 0.006, "chrome", closed=True, segs=8)

    front = y < 0
    start = (x + to[0] * 0.05, y + to[1] * 0.05, foot - 0.04)
    end = (to[0] * -0.25, F["y"] + to[1] * -0.25, F["rim"] + (0.07 if front else 0.02))
    _chute(kit, start, end, 0.13)
    if source == "album_blue":
        n = _chute_normal(start, end)
        mid = [start[i] + (end[i] - start[i]) * 0.45 + n[i] * 0.037 for i in range(3)]
        _lp(kit, "chute_records", mid, n, _P + source)

    tw = 0.07 + 0.0185 * len(tag)
    kit.bevel_box("tags", (x - tw / 2, y - 0.034, TAG_Z - 0.024), (x + tw / 2, y - 0.018, TAG_Z + 0.024),
                  "lacquer_black", width=0.003, segs=1)
    kit.text("tags", tag, (x, y - 0.034, TAG_Z), 0.022, "brass", depth=0.002)


def _chute(kit, start, end, half):
    """A brushed tray from start to end (its floor's centreline), with low side rails."""
    side = _unit((end[1] - start[1], start[0] - end[0], 0))
    kit.bar("chutes", start, end, (0, 0, 1), 2 * half, 0.006, "aluminium")
    for s in (-1, 1):
        p = [start[i] + side[i] * s * half + (0, 0, 0.0175)[i] for i in range(3)]
        q = [end[i] + side[i] * s * half + (0, 0, 0.0175)[i] for i in range(3)]
        kit.bar("chutes", p, q, (0, 0, 1), 0.006, 0.035, "aluminium")


def _belt(kit):
    """The conveyor: a rubber belt round an oval on chrome legs, with a low slot that keeps the played records upright
    as they roll round the back to the front again."""
    B = BELT
    top = B["top"]
    path = [(x, y, 0.0) for x, y in _oval(B["r"])]
    kit.sweep("belt", path, True, _rect(-B["w"], B["w"], top - 0.012, top), (0, 0, 1), "rubber", side=1)
    kit.sweep("belt", path, True, _rect(-0.03, 0.03, top - 0.05, top - 0.012), (0, 0, 1), "satin_black", side=1)
    for u0, u1 in ((-0.015, -0.011), (0.011, 0.015)):
        kit.sweep("belt", path, True, _rect(u0, u1, top, top + 0.02), (0, 0, 1), "aluminium", side=1)
    length = 2 * math.pi * B["r"] + 4 * B["half"]
    for k in range(8):
        (px, py), _ = _belt_at(length * (k + 0.5) / 8)
        kit.lathe("belt", (px, py, 0), [(0.03, 0.0), (0.03, 0.008), (0.012, 0.016), (0.012, top - 0.05)], "chrome",
                  segs=12)
    sources = list(SOURCES)
    # From just past the cabinet's front, round the right end and the back, into the left end.
    s, end, k = length - 0.45, length + 1.4 * math.pi * B["r"] + 2 * B["half"], 0
    while s < end:
        (px, py), (tx, ty) = _belt_at(s)
        _lp(kit, "belt_records", (px, py, top + LP_R + 0.002), (-ty, tx, 0), _P + sources[k % 4])
        s, k = s + BELT_SPACING, k + 1


def _lp(kit, part, centre, axis, vinyl, segs=24):
    """A light LP round `centre`, facing along `axis`: rounded rim and labels on both faces."""
    R, t = LP_R, parts.LP["thickness"]
    label, hole = parts.LP["label"], parts.LP["hole"]
    base = tuple(centre[i] - axis[i] * t / 2 for i in range(3))
    kit.lathe(part, base, [(label, 0.0), (R - 0.0008, 0.0), (R, t / 2), (R - 0.0008, t), (label, t)], vinyl,
              axis=axis, segs=segs)
    kit.lathe(part, base, [(label, t + 0.0001), (hole, t + 0.0001)], "label_paper", axis=axis, segs=segs)
    kit.lathe(part, base, [(hole, -0.0001), (label, -0.0001)], "label_paper", axis=axis, segs=segs)


def _rect(u0, u1, v0, v1):
    """A closed anticlockwise rectangle profile."""
    return [(u0, v0), (u1, v0), (u1, v1), (u0, v1), (u0, v0)]


def _arched(w, bottom, spring, segs=24):
    """A round-topped outline in x-z: up the left side from `bottom`, over a half circle of radius w centred at
    `spring`, down the right side."""
    arc = [(w * math.cos(math.pi * (1 - i / segs)), spring + w * math.sin(math.pi * (1 - i / segs)))
           for i in range(segs + 1)]
    return [(-w, bottom)] + arc + [(w, bottom)]


def _oval(r, segs=16):
    """The conveyor's closed path at radius r from its end centres."""
    B = BELT
    pts = []
    for cx, a0 in ((B["half"], -math.pi / 2), (-B["half"], math.pi / 2)):
        for i in range(segs + 1):
            a = a0 + math.pi * i / segs
            pts.append((cx + r * math.cos(a), B["y"] + r * math.sin(a)))
    return pts


def _belt_at(s):
    """The point and travel direction at distance s along the belt, anticlockwise from the front of its right end."""
    B = BELT
    h, r, y = B["half"], B["r"], B["y"]
    arc, run = math.pi * r, 2 * h
    s %= 2 * (arc + run)
    for cx, a0, sx in ((h, -math.pi / 2, None), (None, None, -1), (-h, math.pi / 2, None), (None, None, 1)):
        span = arc if cx is not None else run
        if s <= span:
            if cx is None:
                return (sx * (s - h), y - sx * r), (sx, 0)
            a = a0 + s / r
            return (cx + r * math.cos(a), y + r * math.sin(a)), (-math.sin(a), math.cos(a))
        s -= span
    return (h, y - r), (1, 0)


def _chute_normal(start, end):
    """The upward normal of a chute's floor."""
    d = _unit(tuple(end[i] - start[i] for i in range(3)))
    side = _unit((d[1], -d[0], 0))
    n = (side[1] * d[2] - side[2] * d[1], side[2] * d[0] - side[0] * d[2], side[0] * d[1] - side[1] * d[0])
    return n if n[2] > 0 else tuple(-c for c in n)


def _unit(v):
    """v scaled to length 1."""
    n = math.sqrt(sum(c * c for c in v))
    return tuple(c / n for c in v)
