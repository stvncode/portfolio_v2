"""AI Radio DJ: a vintage on-air radio booth to walk round. A walnut broadcast desk with an enamel console, VU meters
and two turntables stands before a buttoned booth screen crowned by an ON AIR light box. A capsule microphone hangs
from a sprung boom arm, ringed by a slow carousel of speech-bubble cards (Intro, Weather, News, Transition), and two
vintage studio monitors with bare cones flank the booth.

Parts the browser animates (meshes <room>_sculpture_ai-radio-dj_<part>):
- carousel_unbaked: hoop, spokes, wires and cards; turns about the vertical axis through its bounds' centre (the mic).
  Intro hangs front-right in the static pose, then Weather, News and Transition going anticlockwise from above.
- on_air_unbaked: the sign's glowing faces and letters, to light while a card passes the front of the mic.
- cone_left, cone_right: the monitors' cones and dust caps, to pulse on their bounds' centres.
- turntable_left_record, turntable_right_record: the LPs, to spin.
"""
import math
import os

import bpy

from . import parts
from .kit import UNBAKED

EXHIBIT_ID = "ai-radio-dj"

# The booth sits this far back on its stand, so it and the cards in front of it centre on the free top.
SHIFT = 0.2
RUG = 0.012
DESK_TOP = 0.945
SCREEN = {"y": 0.67, "t": 0.09, "half": 0.95, "h": 2.05, "wing": 0.62, "wing_h": 1.85, "angle": 40}
# The mic's axis and the capsule's centre height, in the shifted frame.
MIC = (0.0, -0.52, 1.615)
CARDS = (("Intro", -45), ("Weather", 45), ("News", 135), ("Transition", -135))
CARD = {"w": 0.42, "h": 0.22, "t": 0.012, "r": 0.05, "label": 0.05, "wire_x": 0.14}
HOOP = {"r": 0.5, "z": 0.2, "card_top": 0.115}
# The boom's tip, over the mic.
TIP_Z = 1.86


def build(kit, spec):
    """Builds the booth on its free top: rug, screen and sign at the back, desk, console and turntables, the boom mic
    with its card carousel, and a monitor either side."""
    k = kit.at(0, SHIFT, 0)
    k.bevel_box("booth", (-1.15, -1.15, 0), (1.15, 0.55, RUG), "ai-radio-dj_rug", width=0.004, segs=2)
    _screen(k.at(0, SCREEN["y"], 0))
    _on_air(k.at(0, SCREEN["y"], SCREEN["h"] + 0.035))
    _desk(k.at(0, 0, RUG))
    _console(k.at(0, 0, RUG + DESK_TOP))
    for side, x in (("left", -0.69), ("right", 0.69)):
        parts.turntable(k.at(x, -0.03, RUG + DESK_TOP), name=f"turntable_{side}")
    _boom(k, RUG + DESK_TOP)
    mic = k.at(*MIC)
    _mic(mic, TIP_Z - MIC[2])
    _carousel(mic)
    sx = min(1.55, kit.width / 2 - 0.42)
    _monitor(k.at(-sx, -0.55, 0, 25), "left")
    _monitor(k.at(sx, -0.55, 0, -25), "right")


def _screen(k):
    """The booth's back screen: a straight centre panel and two wings angled forward round the desk."""
    s = SCREEN
    _panel(k, -s["half"], s["half"], s["h"])
    _panel(k.at(s["half"], 0, 0, -s["angle"]), 0.0, s["wing"], s["wing_h"])
    _panel(k.at(-s["half"], 0, 0, s["angle"]), -s["wing"], 0.0, s["wing_h"])


def _panel(k, x0, x1, h):
    """One screen panel from x0 to x1, h tall and facing -y: a walnut frame round a buttoned velvet cushion, a cap rail
    on top and a fielded walnut panel behind."""
    t, frame = SCREEN["t"], 0.075
    k.bevel_box("booth", (x0, -t / 2, 0), (x1, t / 2, h), "walnut", width=0.008, segs=2)
    k.bevel_box("booth", (x0 - 0.012, -t / 2 - 0.014, h), (x1 + 0.012, t / 2 + 0.014, h + 0.035), "walnut",
                width=0.008, segs=2)
    k.bevel_box("booth", (x0 + 0.004, -t / 2 - 0.01, 0), (x1 - 0.004, -t / 2 + 0.01, 0.12), "walnut", width=0.006,
                segs=2)
    lo, hi = 0.16, h - frame
    k.bevel_box("booth", (x0 + frame, t / 2 - 0.004, lo), (x1 - frame, t / 2 + 0.014, hi), "walnut", width=0.01, segs=2)
    face = -t / 2 - 0.035
    k.bevel_box("booth", (x0 + frame, face, lo), (x1 - frame, -t / 2 + 0.01, hi), "ai-radio-dj_padding", width=0.022,
                segs=3)
    cols = max(1, round((x1 - x0 - 2 * frame) / 0.2))
    rows = max(1, round((hi - lo) / 0.2))
    dx, dz = (x1 - x0 - 2 * frame) / cols, (hi - lo) / rows
    for i in range(cols + 1):
        for j in range(rows + 1):
            if (i + j) % 2 or i in (0, cols) or j in (0, rows):
                continue
            k.lathe("booth", (x0 + frame + i * dx, face, lo + j * dz),
                    [(0.014, -0.004), (0.014, 0.001), (0.01, 0.006), (0.0, 0.007)], "brass", axis=(0, -1, 0),
                    segs=8)


def _on_air(k):
    """The ON AIR light box on two posts on the screen's cap, lit on both faces."""
    for x in (-0.2, 0.2):
        k.lathe("booth", (x, 0, 0), [(0.016, 0), (0.016, 0.006), (0.01, 0.01), (0.01, 0.052), (0.0, 0.052)],
                "chrome", segs=16)
    k.bevel_box("booth", (-0.36, -0.07, 0.05), (0.36, 0.07, 0.3), "lacquer_black", width=0.014, segs=3)
    for face, watts in ((k, 6), (k.at(0, 0, 0, 180), 4)):
        face.box("booth", (-0.33, -0.076, 0.074), (0.33, -0.069, 0.276), "chrome", skip=("+y",))
        face.face("on_air", [(-0.315, -0.077, 0.088), (0.315, -0.077, 0.088), (0.315, -0.077, 0.262),
                             (-0.315, -0.077, 0.262)], "ai-radio-dj_on_air", (0, -1, 0))
        _text(face, "on_air", "ON AIR", (0, -0.077, 0.175), 0.1, "ai-radio-dj_on_air_letters", 0.003, 4)
        face.lamp((0, -0.3, 0.175), watts, (1.0, 0.12, 0.06), radius=0.06)


def _desk(k):
    """The standing broadcast desk: a walnut cabinet on a black kick plinth with fielded panels, a brass rail under
    the overhanging top."""
    w, d, body = 1.9, 0.76, 0.9
    k.box("desk", (-w / 2 + 0.05, -d / 2 + 0.05, 0), (w / 2 - 0.05, d / 2 - 0.05, 0.08), "satin_black", skip=("-z",))
    k.bevel_box("desk", (-w / 2, -d / 2, 0.08), (w / 2, d / 2, body), "walnut", width=0.006, segs=2)
    for x0, x1 in ((-0.9, -0.32), (-0.28, 0.28), (0.32, 0.9)):
        k.bevel_box("desk", (x0, -d / 2 - 0.018, 0.15), (x1, -d / 2 + 0.004, 0.83), "walnut", width=0.006, segs=2)
    for sx in (-1, 1):
        x0, x1 = sorted((sx * (w / 2 - 0.004), sx * (w / 2 + 0.018)))
        k.bevel_box("desk", (x0, -0.31, 0.15), (x1, 0.31, 0.83), "walnut", width=0.006, segs=2)
    k.box("desk", (-w / 2 + 0.02, -d / 2 - 0.008, 0.862), (w / 2 - 0.02, -d / 2 + 0.002, 0.874), "brass")
    k.bevel_box("desk", (-w / 2 - 0.03, -d / 2 - 0.04, body), (w / 2 + 0.03, d / 2 + 0.02, DESK_TOP), "walnut",
                width=0.01, segs=3)


def _console(k):
    """The console on the desk top: an enamel slope of rotary pots between walnut cheeks, and a meter bridge with two
    glowing VU meters."""
    lip, back, rise = (-0.08, 0.045), (0.2, 0.19), 0.33
    _prism_x(k, "desk", [(-0.08, 0), lip, back, (0.2, 0)], -0.39, 0.39, "ai-radio-dj_panel")
    cheek = [(-0.09, 0), (-0.09, lip[1] + 0.012), (0.2, back[1] + 0.012), (0.2, 0)]
    for x in (-0.42, 0.39):
        _prism_x(k, "desk", cheek, x, x + 0.03, "walnut")
    k.bevel_box("desk", (-0.42, 0.2, 0), (0.42, 0.34, rise), "walnut", width=0.008, segs=2)
    k.box("desk", (-0.39, 0.192, back[1]), (0.39, 0.2, rise - 0.015), "ai-radio-dj_panel", skip=("+y", "-z"))

    sy, sz = back[0] - lip[0], back[1] - lip[1]
    length = math.hypot(sy, sz)
    u, n = (sy / length, sz / length), (0, -sz / length, sy / length)
    for s, knob, skirt in ((0.085, 0.022, 0.03), (0.2, 0.013, 0.018)):
        for i in range(7):
            x = -0.3 + 0.1 * i
            at = (x, lip[0] + u[0] * s, lip[1] + u[1] * s)
            k.lathe("desk", at, [(skirt, 0.0), (skirt, 0.003), (0.0, 0.003)], "aluminium", axis=n, segs=20)
            top = knob * 1.5
            k.lathe("desk", tuple(a + b * 0.003 for a, b in zip(at, n)),
                    [(knob, 0.0), (knob, top * 0.75), (knob * 0.85, top * 0.95), (knob * 0.5, top), (0.0, top)],
                    "ai-radio-dj_bakelite", axis=n, segs=16)

    for cx in (-0.17, 0.17):
        cz = 0.255
        k.box("desk", (cx - 0.07, 0.184, cz - 0.048), (cx + 0.07, 0.192, cz + 0.048), "chrome", skip=("+y",))
        k.face("desk", [(cx - 0.06, 0.183, cz - 0.04), (cx + 0.06, 0.183, cz - 0.04), (cx + 0.06, 0.183, cz + 0.04),
                        (cx - 0.06, 0.183, cz + 0.04)], "ai-radio-dj_vu", (0, -1, 0))
        k.bar("desk", (cx - 0.012, 0.1815, cz - 0.034), (cx + 0.026, 0.1815, cz + 0.032), (0, -1, 0), 0.0016, 0.001,
              "satin_black")
    k.lamp((0, 0.0, 0.26), 1.0, (1.0, 0.62, 0.26), radius=0.04)


def _boom(k, top):
    """A sprung two-section boom arm clamped to the desk's back corner, reaching over the front edge to the mic."""
    base = (0.8, 0.27)
    k.lathe("boom", (*base, top), [(0.0, 0.0), (0.045, 0.0), (0.045, 0.02), (0.03, 0.03), (0.0, 0.03)], "black_metal",
            segs=24)
    pivot = (*base, top + 0.4)
    k.tube("boom", [(*base, top + 0.03), (*base, pivot[2] - 0.015)], 0.013, "chrome", segs=16)
    elbow = (0.42, -0.02, 2.02)
    tip = (MIC[0], MIC[1], TIP_Z)
    for p, q in ((pivot, elbow), (elbow, tip)):
        _arm(k, p, q)
    for joint, toward in ((pivot, elbow), (elbow, tip), (tip, elbow)):
        k.lathe("boom", joint, [(0.0, -0.026), (0.018, -0.026), (0.018, 0.026), (0.0, 0.026)], "black_metal",
                axis=_side(joint, toward), segs=16)
    side = _side(elbow, tip)
    k.lathe("boom", _add(elbow, side, 0.026), [(0.0, 0.0), (0.012, 0.0), (0.012, 0.014), (0.0, 0.016)], "chrome",
            axis=side, segs=16)


def _arm(k, p, q):
    """One boom section from p to q: twin black rods, and a chrome spring stretched along the middle above them."""
    side = _side(p, q)
    along = _unit(tuple(b - a for a, b in zip(p, q)))
    up = _cross(side, along)
    for s in (-1, 1):
        k.tube("boom", [_add(p, side, s * 0.016), _add(q, side, s * 0.016)], 0.007, "black_metal", up=side, segs=10)
    length = math.dist(p, q)
    start, end = 0.22 * length, 0.78 * length
    coil, pitch, steps = 0.007, 0.026, 6
    turns = int((end - start) / pitch)
    path = []
    for i in range(turns * steps + 1):
        a = 2 * math.pi * i / steps
        d = start + (end - start) * i / (turns * steps)
        c = _add(p, along, d)
        c = _add(c, up, 0.026 + coil * math.cos(a))
        path.append(_add(c, side, coil * math.sin(a)))
    k.tube("boom", path, 0.0016, "chrome", up=along, segs=4)
    for d in (start, end):
        c = _add(p, along, d)
        k.tube("boom", [_add(c, up, 0.026), c], 0.0016, "chrome", up=along, segs=5)
        k.tube("boom", [_add(c, side, -0.016), _add(c, side, 0.016)], 0.003, "black_metal", up=up, segs=8)


def _mic(k, drop):
    """A vintage capsule microphone in a chrome yoke, hanging on a rod `drop` above its centre."""
    radius, half, p = 0.052, 0.124, 2.6

    def r_at(h, grow=0.0):
        return radius * max(0.0, 1 - abs(h / half) ** p) ** (1 / p) + grow

    hs = [half * math.copysign(abs(math.sin(math.radians(a))) ** (2 / p), a) for a in range(-90, 91, 10)]
    k.lathe("mic", (0, 0, 0), [(r_at(h), h) for h in hs], "ai-radio-dj_mesh", segs=24)
    end = 0.075
    for sign in (-1, 1):
        cap = [h for h in hs if h * sign > end]
        ring = [(r_at(sign * end) - 0.002, sign * end), (r_at(sign * end, 0.0015), sign * end)]
        ring += [(r_at(h, 0.0015), h) for h in sorted(cap, key=abs)][:-1] + [(0.0, sign * (half + 0.0015))]
        k.lathe("mic", (0, 0, 0), ring if sign > 0 else ring[::-1], "chrome", segs=24)
    for h in (-0.04, 0.04):
        r = r_at(h, 0.0012)
        k.tube("mic", [(r * math.cos(2 * math.pi * i / 24), r * math.sin(2 * math.pi * i / 24), h) for i in range(24)],
               0.0025, "chrome", closed=True, segs=6)
    k.lathe("mic", (0, 0, 0), [(radius - 0.002, -0.015), (radius + 0.003, -0.012), (radius + 0.003, 0.012),
                               (radius - 0.002, 0.015)], "chrome", segs=24)
    yoke_x, yoke_z = 0.07, 0.148
    for sx in (-1, 1):
        k.bar("mic", (sx * yoke_x, 0, 0), (sx * yoke_x, 0, yoke_z), (1, 0, 0), 0.02, 0.006, "chrome")
        k.lathe("mic", (sx * (yoke_x + 0.003), 0, 0), [(0.0, 0.0), (0.016, 0.0), (0.016, 0.011), (0.012, 0.016),
                                                      (0.0, 0.016)], "chrome", axis=(sx, 0, 0), segs=16)
    k.bar("mic", (-yoke_x - 0.003, 0, yoke_z), (yoke_x + 0.003, 0, yoke_z), (0, 0, 1), 0.02, 0.006, "chrome")
    k.tube("mic", [(-yoke_x, 0, 0), (yoke_x, 0, 0)], 0.006, "chrome", up=(0, 0, 1), segs=10)
    k.tube("mic", [(0, 0, yoke_z), (0, 0, drop)], 0.007, "chrome", up=(1, 0, 0), segs=12)


def _carousel(k):
    """The slow carousel round the mic: a brass hoop on four spokes from a collar on the mic's rod, with a speech-bubble
    card hanging from it on fine wires at each quarter, labelled on both faces."""
    c, z = HOOP, HOOP["z"]
    k.lathe("carousel", (0, 0, z), [(0.008, -0.016), (0.022, -0.016), (0.022, 0.016), (0.008, 0.016), (0.008, -0.016)],
            "brass", segs=20)
    k.tube("carousel", [(c["r"] * math.cos(2 * math.pi * i / 64), c["r"] * math.sin(2 * math.pi * i / 64), z)
                        for i in range(64)], 0.0045, "brass", closed=True, segs=8)
    wire = CARD["wire_x"]
    radius = math.sqrt(c["r"] ** 2 - wire ** 2)
    body = c["card_top"] - CARD["h"] / 2
    for label, angle in CARDS:
        spoke = math.radians(angle + 45)
        k.tube("carousel", [(0.022 * math.cos(spoke), 0.022 * math.sin(spoke), z),
                            (c["r"] * math.cos(spoke), c["r"] * math.sin(spoke), z)], 0.0035, "brass", segs=8)
        a = math.radians(angle)
        card = k.at(radius * math.cos(a), radius * math.sin(a), body, angle + 90)
        _card(card, label, z - 0.004 - body)


def _card(k, label, hang):
    """One speech-bubble card centred on its body, facing -y, hanging on two wires `hang` up to the hoop."""
    w, h, t = CARD["w"], CARD["h"], CARD["t"]
    _slab(k, "carousel", _bubble(w, h, CARD["r"]), t, "ai-radio-dj_card")
    for face in (k, k.at(0, 0, 0, 180)):
        _text(face, "carousel", label, (0, -t / 2, 0.004), CARD["label"], "ai-radio-dj_ink", 0.002, 3)
    for x in (-CARD["wire_x"], CARD["wire_x"]):
        k.tube("carousel", [(x, 0, h / 2), (x, 0, hang)], 0.0008, "chrome", up=(1, 0, 0), segs=6)


def _monitor(k, side):
    """A vintage studio monitor on tapered legs: a walnut cabinet framing a black baffle with a bare 15-inch cone and
    a horn above it. The cone and dust cap are their own part, cone_<side>, so they can pulse."""
    name = f"monitor_{side}"
    w, d, legs, top = 0.62, 0.42, 0.17, 1.1
    front = -d / 2
    for sx in (-1, 1):
        for sy in (-1, 1):
            at = (sx * 0.25, sy * 0.14, 0)
            k.lathe(name, at, [(0.0, 0.0), (0.013, 0.0), (0.0135, 0.035), (0.0, 0.035)], "brass", segs=12)
            k.lathe(name, at, [(0.013, 0.035), (0.02, legs), (0.0, legs)], "walnut", segs=12)
    sleeve = 0.17
    k.bevel_box(name, (-w / 2, front + sleeve, legs), (w / 2, d / 2, top), "walnut", width=0.008, segs=3)
    k.box(name, (-w / 2, front, legs), (w / 2, front + sleeve, top), "walnut", skip=("-y", "+y"))
    f = 0.03
    for lo, hi in (((-w / 2, legs), (-w / 2 + f, top)), ((w / 2 - f, legs), (w / 2, top)),
                   ((-w / 2 + f, legs), (w / 2 - f, legs + f)), ((-w / 2 + f, top - f), (w / 2 - f, top))):
        k.bevel_box(name, (lo[0], front - 0.02, lo[1]), (hi[0], front + 0.001, hi[1]), "walnut", width=0.004, segs=2)

    woofer = (0.0, front, 0.52)
    hole = _woofer(k, woofer, 0.19, name, f"cone_{side}")
    holes = [[(woofer[0] + hole * math.cos(a), front, woofer[2] + hole * math.sin(a))
              for a in (2 * math.pi * i / 40 for i in range(40))]]
    hz, hw, hh = 0.93, 0.16, 0.055
    holes.append([(-hw, front, hz - hh), (hw, front, hz - hh), (hw, front, hz + hh), (-hw, front, hz + hh)])
    k.plate(name, [(-w / 2, front, legs), (w / 2, front, legs), (w / 2, front, top), (-w / 2, front, top)], holes,
            "satin_black", (0, -1, 0))
    _horn(k, name, front, hz, hw, hh)


def _woofer(k, at, radius, part, cone):
    """A large driver on the baffle plane at `at`, facing -y, its cone and dust cap in part `cone`; returns the radius
    of the hole it covers. After parts._driver, with a deeper cone of lighter paper."""
    outer, inner, cap = radius * 0.86, radius * 0.72, radius * 0.24
    depth = 0.06
    c, r = (outer + inner) / 2, (outer - inner) / 2
    k.lathe(part, at, [(radius, 0), (radius, 0.004), (radius - 0.004, 0.008), (outer + 0.003, 0.008), (outer, 0.005)],
            "satin_black", axis=(0, -1, 0), segs=40)
    k.lathe(part, at, [(c + r * math.cos(a), 0.005 + r * math.sin(a)) for a in parts._steps(0, 180, 6)], "rubber",
            axis=(0, -1, 0), segs=40)
    k.lathe(cone, at, [(inner + (cap - inner) * s, 0.005 - depth * s ** 0.8) for s in (0, 0.25, 0.5, 0.75, 1)],
            "ai-radio-dj_cone_paper", axis=(0, -1, 0), segs=40)
    k.lathe(cone, at, [(cap * math.cos(a), 0.005 - depth + 0.4 * cap * math.sin(a)) for a in parts._steps(0, 90, 5)],
            "satin_black", axis=(0, -1, 0), segs=40)
    return (radius + outer) / 2


def _horn(k, part, front, z, hw, hh):
    """A sectoral horn set into the baffle: black flared walls back to the throat inside an aluminium flange."""
    depth, tw, th = 0.15, 0.022, 0.014
    mouth = [(-hw, front, z - hh), (hw, front, z - hh), (hw, front, z + hh), (-hw, front, z + hh)]
    throat = [(-tw, front + depth, z - th), (tw, front + depth, z - th), (tw, front + depth, z + th),
              (-tw, front + depth, z + th)]
    for i, normal in enumerate(((0, 0, 1), (-1, 0, 0), (0, 0, -1), (1, 0, 0))):
        j = (i + 1) % 4
        k.face(part, [mouth[i], mouth[j], throat[j], throat[i]], "satin_black", normal)
    k.face(part, throat, "satin_black", (0, -1, 0))
    f = 0.014
    for lo, hi in (((-hw - f, z - hh - f), (hw + f, z - hh)), ((-hw - f, z + hh), (hw + f, z + hh + f)),
                   ((-hw - f, z - hh), (-hw, z + hh)), ((hw, z - hh), (hw + f, z + hh))):
        k.box(part, (lo[0], front - 0.004, lo[1]), (hi[0], front, hi[1]), "aluminium", skip=("+y",))


def _bubble(w, h, r):
    """A speech bubble's outline in (x, z), anticlockwise round its body's centre: a rounded rectangle with a tail
    slanting down from under its left half."""
    pts = []
    for cx, cz, a0 in ((w / 2 - r, h / 2 - r, 0), (-w / 2 + r, h / 2 - r, 90), (-w / 2 + r, -h / 2 + r, 180)):
        pts += [(cx + r * math.cos(math.radians(a0 + 15 * i)), cz + r * math.sin(math.radians(a0 + 15 * i)))
                for i in range(7)]
    pts += [(-0.12, -h / 2), (-0.155, -h / 2 - 0.062), (-0.148, -h / 2 - 0.066), (-0.04, -h / 2)]
    cx, cz = w / 2 - r, -h / 2 + r
    pts += [(cx + r * math.cos(math.radians(270 + 15 * i)), cz + r * math.sin(math.radians(270 + 15 * i)))
            for i in range(7)]
    return pts


def _slab(k, part, outline, t, mat):
    """A flat slab t thick round local y = 0 with an anticlockwise (x, z) outline, faced toward -y and +y."""
    k.plate(part, [(x, -t / 2, z) for x, z in outline], [], mat, (0, -1, 0))
    k.plate(part, [(x, t / 2, z) for x, z in outline], [], mat, (0, 1, 0))
    for (x0, z0), (x1, z1) in zip(outline, outline[1:] + outline[:1]):
        k.face(part, [(x0, -t / 2, z0), (x1, -t / 2, z1), (x1, t / 2, z1), (x0, t / 2, z0)], mat, (z1 - z0, 0, x0 - x1))


def _prism_x(k, part, poly, x0, x1, mat):
    """A slab from x0 to x1 through a convex (y, z) outline standing on z = 0, open underneath."""
    cy, cz = sum(p[0] for p in poly) / len(poly), sum(p[1] for p in poly) / len(poly)
    for x, nx in ((x0, -1), (x1, 1)):
        k.face(part, [(x, y, z) for y, z in poly], mat, (nx, 0, 0))
    for (y0, z0), (y1, z1) in zip(poly, poly[1:] + poly[:1]):
        if z0 == z1 == 0:
            continue
        k.face(part, [(x0, y0, z0), (x1, y0, z0), (x1, y1, z1), (x0, y1, z1)], mat,
               (0, (y0 + y1) / 2 - cy, (z0 + z1) / 2 - cz))


def _text(k, part, text, center, height, mat, depth, resolution):
    """kit.text at a lower curve resolution and without the hidden back faces: Inter at the kit's default costs about
    2k triangles a word."""
    m = k.mat(mat)
    b = k.part(part if m["bake"] else part + UNBAKED, bool(m["bake"]))
    cu = bpy.data.curves.new("sculpture_text", "FONT")
    cu.body = text
    cu.resolution_u = resolution
    font = bpy.utils.system_resource("DATAFILES", path="fonts/Inter.woff2")
    cu.font = bpy.data.fonts.load(font if font and os.path.exists(font) else "<builtin>", check_existing=True)
    cu.extrude = depth / 2
    ob = bpy.data.objects.new("sculpture_text", cu)
    bpy.context.scene.collection.objects.link(ob)
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(ob)
    bpy.data.curves.remove(cu)
    xs, ys = [v.co.x for v in me.vertices], [v.co.y for v in me.vertices]
    s = height / (max(ys) - min(ys))
    mx, my = (max(xs) + min(xs)) / 2, (max(ys) + min(ys)) / 2
    cx, cy, cz = center
    group = next(k.br._weld_groups)
    for p in me.polygons:
        if p.normal.z < -0.9:
            continue
        pts = [me.vertices[i].co for i in p.vertices]
        b.face([k.place(cx + (c.x - mx) * s, cy - c.z - depth / 2, cz + (c.y - my) * s) for c in pts], m,
               normal=k.turn(p.normal.x, -p.normal.z, p.normal.y), group=group)
    bpy.data.meshes.remove(me)


def _side(p, q):
    """The horizontal unit vector square to the line from p to q."""
    return _unit((q[1] - p[1], p[0] - q[0], 0.0))


def _unit(v):
    """v scaled to length 1."""
    n = math.sqrt(sum(a * a for a in v))
    return tuple(a / n for a in v)


def _cross(a, b):
    """The cross product a x b."""
    return (a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])


def _add(p, v, s):
    """p moved s along v."""
    return tuple(a + b * s for a, b in zip(p, v))
