"""Shared parts, so every sculpture has one manufactured look: records, turntables, speakers, towers and pedestals at
real-world sizes. Each builds in the kit's frame standing on z = 0 and facing -y; place one with kit.at(x, y, z, rot).
`name` names its parts, so a piece can restyle or animate each instance.
"""
import math

LP = {"radius": 0.1524, "thickness": 0.0018, "label": 0.0508, "hole": 0.0036, "runout": 0.06, "leadin": 0.004}
# How far a groove band sits under the land, and the glossy gap between tracks.
GROOVE, TRACK_GAP = 0.0002, 0.0012
TURNTABLE = {"w": 0.453, "d": 0.353, "feet": 0.03, "body": 0.085, "platter": (-0.048, 0.004), "pivot": (0.152, 0.088),
             "arm": 0.23}
# Drivers under this trim-ring radius are dome tweeters.
TWEETER = 0.05


def record(kit, name="record", label="label_paper", grooves="vinyl_grooves", tracks=(0.22, 0.16, 0.27, 0.12, 0.23),
           segs=72):
    """A 12-inch LP lying on z = 0 round the origin: rounded rim and glossy lead-in, groove bands (`tracks` are their
    shares of the playing area, outermost first) parted by glossy gaps, the run-out and a paper label. Returns the top
    height."""
    R, t, hole = LP["radius"], LP["thickness"], LP["hole"]
    lip = 0.0008
    kit.lathe(name, (0, 0, 0), [(hole, 0), (R - lip, 0), (R, lip), (R, t - lip), (R - lip, t), (R - LP["leadin"], t)],
              "vinyl", segs=segs)
    r = R - LP["leadin"]
    usable = r - LP["runout"] - TRACK_GAP * (len(tracks) - 1)
    for i, share in enumerate(tracks):
        inner = r - usable * share / sum(tracks)
        kit.lathe(name, (0, 0, 0), [(r, t), (r, t - GROOVE), (inner, t - GROOVE), (inner, t)], grooves, segs=segs)
        if i < len(tracks) - 1:
            kit.lathe(name, (0, 0, 0), [(inner, t), (inner - TRACK_GAP, t)], "vinyl", segs=segs)
        r = inner - TRACK_GAP
    kit.lathe(name, (0, 0, 0), [(LP["runout"], t), (LP["label"], t)], "vinyl", segs=segs)
    kit.lathe(name, (0, 0, 0), [(LP["label"], t), (LP["label"], t + 0.0001), (hole, t + 0.0001), (hole, 0)], label,
              segs=segs)
    return t


def turntable(kit, name="turntable", record_on=True, label="label_paper", grooves="vinyl_grooves", body="satin_black",
              playing=True):
    """A direct-drive turntable with SL-1200 proportions (45 x 35 cm) on rubber feet: aluminium platter, slip mat,
    spindle, tonearm with counterweight, headshell and arm rest, start button, speed buttons and pitch fader. With
    `record_on` an LP lies on the mat in its own part `<name>_record`, so it can spin; `playing` swings the arm onto it.
    Returns {"spindle": (x, y), "record_top": z, "top": z} in the kit's frame."""
    T = TURNTABLE
    w, d, foot = T["w"], T["d"], T["feet"]
    top = foot + T["body"]
    kit.bevel_box(name, (-w / 2, -d / 2, foot), (w / 2, d / 2, top), body, width=0.008, segs=3)
    for sx in (-1, 1):
        for sy in (-1, 1):
            kit.lathe(name, (sx * (w / 2 - 0.055), sy * (d / 2 - 0.05), 0),
                      [(0, 0), (0.029, 0), (0.031, 0.003), (0.031, foot - 0.006), (0.026, foot)], "rubber", segs=24)

    px, py = T["platter"]
    kit.lathe(name, (px, py, 0), [(0.158, top + 0.002), (0.166, top + 0.004), (0.166, top + 0.028),
                                  (0.1645, top + 0.0295), (0.152, top + 0.0295)], "aluminium", segs=96)
    mat_top = top + 0.0325
    kit.lathe(name, (px, py, 0), [(0.152, top + 0.0295), (0.152, mat_top), (0.0, mat_top)], "rubber", segs=96)
    kit.lathe(name, (px, py, 0), [(0.0036, mat_top), (0.0036, mat_top + 0.012), (0.003, mat_top + 0.0145),
                                  (0.0, mat_top + 0.0155)], "chrome", segs=24)
    record_top = mat_top
    if record_on:
        record_top = mat_top + record(kit.at(px, py, mat_top), f"{name}_record", label, grooves)

    qx, qy = T["pivot"]
    swing = _arm_swing(px - qx, py - qy, T["arm"], 0.125) if playing and record_on else 0.0
    arm_z = record_top + 0.022
    kit.lathe(name, (qx, qy, 0), [(0.042, top), (0.042, top + 0.006), (0.039, top + 0.009), (0.0, top + 0.009)],
              "aluminium", segs=48)
    kit.lathe(name, (qx, qy, 0), [(0.026, top + 0.009), (0.026, top + 0.022), (0.024, top + 0.024), (0.0, top + 0.024)],
              "black_metal", segs=40)
    kit.lathe(name, (qx, qy, 0), [(0.011, top + 0.024), (0.011, arm_z - 0.01), (0.0, arm_z - 0.01)], "black_metal",
              segs=24)
    _tonearm(kit.at(qx, qy, 0, -swing), name, arm_z, record_top)
    rest = (qx, qy - 0.17)
    kit.lathe(name, (*rest, 0), [(0.005, top), (0.005, arm_z - 0.008), (0.0, arm_z - 0.008)], "black_metal", segs=16)
    kit.bevel_box(name, (rest[0] - 0.008, rest[1] - 0.006, arm_z - 0.01),
                  (rest[0] + 0.008, rest[1] + 0.006, arm_z - 0.005), "rubber", width=0.0015, segs=1)

    kit.bevel_box(name, (-0.205, -0.16, top), (-0.16, -0.128, top + 0.006), "satin_black", width=0.002, segs=2)
    for x in (-0.15, -0.124):
        kit.bevel_box(name, (x, -0.158, top), (x + 0.02, -0.146, top + 0.004), "aluminium", width=0.0015, segs=1)
    kit.box(name, (0.18, -0.15, top), (0.19, 0.02, top + 0.0006), "rubber", skip=("-z",))
    kit.bevel_box(name, (0.17, -0.072, top), (0.2, -0.056, top + 0.012), "aluminium", width=0.002, segs=2)
    return {"spindle": (px, py), "record_top": record_top, "top": top}


def speaker(kit, w=0.2, h=0.34, d=0.28, drivers=None, name="speaker", body="walnut", baffle="satin_black",
            grille=False):
    """A cabinet speaker standing on z = 0: a veneered box with rounded edges behind a front baffle with drivers, cones
    with surrounds and dust caps or domes in waveguides, optionally behind a fabric grille. `drivers` lists
    (x, z, trim radius) on the baffle, tweeters under 5 cm; the default is a woofer under a tweeter."""
    baffle_d = 0.018
    front = -d / 2
    if drivers is None:
        woofer = min(0.4 * w, 0.3 * h)
        drivers = [(0.0, woofer + 0.03, woofer), (0.0, h - 0.065, 0.04)]
    kit.bevel_box(name, (-w / 2, front + baffle_d, 0), (w / 2, d / 2, h), body, width=0.006, segs=3)
    kit.box(name, (-w / 2, front, 0), (w / 2, front + baffle_d, h), baffle, skip=("-y", "+y", "-z"))
    holes = []
    for x, z, radius in drivers:
        hole = _driver(kit, (x, front, z), radius, name, baffle)
        holes.append([(x + hole * math.cos(a), front, z + hole * math.sin(a))
                      for a in (2 * math.pi * i / 40 for i in range(40))])
    kit.plate(name, [(-w / 2, front, 0), (w / 2, front, 0), (w / 2, front, h), (-w / 2, front, h)], holes, baffle,
              (0, -1, 0))
    if grille:
        kit.bevel_box(name, (-w / 2 + 0.004, front - 0.03, 0.004), (w / 2 - 0.004, front - 0.012, h - 0.004),
                      "grille_cloth", width=0.006, segs=3)


def tower(kit, w=0.2, h=1.0, d=0.3, name="tower", body="walnut", baffle="satin_black", grille=False):
    """A slim floor-standing speaker `h` tall overall: cabinet on a black plinth with spiked feet, a tweeter over a
    midrange and two woofers."""
    spike, plinth = 0.02, 0.022
    for sx in (-1, 1):
        for sy in (-1, 1):
            kit.lathe(name, (sx * (w / 2 + 0.012), sy * (d / 2 + 0.006), 0), [(0.0, 0.0), (0.01, spike - 0.003),
                                                                             (0.01, spike)], "aluminium", segs=20)
    kit.bevel_box(name, (-w / 2 - 0.025, -d / 2 - 0.02, spike), (w / 2 + 0.025, d / 2 + 0.02, spike + plinth),
                  "satin_black", width=0.004, segs=2)
    cab = h - spike - plinth
    woofer = min(0.4 * w, 0.08)
    drivers = [(0.0, cab - 0.085, 0.04), (0.0, cab - 0.235, woofer * 0.94), (0.0, cab - 0.415, woofer),
               (0.0, cab - 0.595, woofer)]
    speaker(kit.at(0, 0, spike + plinth), w, cab, d, drivers, name, body, baffle, grille)


def pedestal(kit, w, d, h, mat=None, style="stone", name="pedestal"):
    """A pedestal standing on z = 0, w by d and h high: "stone" (marble by default) with a moulded base and cap, or
    "lacquer" (white by default), a crisp block floating over a recessed shadow-gap plinth. Returns its top height."""
    if style == "lacquer":
        gap, inset = 0.04, 0.02
        kit.box(name, (-w / 2 + inset, -d / 2 + inset, 0), (w / 2 - inset, d / 2 - inset, gap), "satin_black",
                skip=("-z", "+z"))
        kit.bevel_box(name, (-w / 2, -d / 2, gap), (w / 2, d / 2, h), mat or "lacquer_white", width=0.003, segs=2)
        return h
    mat = mat or "marble"
    kit.box(name, (-w / 2, -d / 2, 0), (w / 2, d / 2, h), mat, skip=("-z",))
    for z, profile in ((0.0, kit.br._skirting_profile(min(0.16, 0.18 * h))), (h, _cap_profile(min(1.0, h)))):
        ring = [(-w / 2, -d / 2, z), (w / 2, -d / 2, z), (w / 2, d / 2, z), (-w / 2, d / 2, z)]
        kit.sweep(name, ring, True, profile, (0, 0, 1), mat, hint=(0, -1, 0))
    return h


def _driver(kit, at, radius, name, trim):
    """One driver on the baffle plane at `at`, facing -y; returns the radius of the hole it covers."""
    x, y, z = at
    if radius < TWEETER:
        kit.lathe(name, at, [(radius, 0), (radius, 0.003), (radius - 0.003, 0.005), (0.026, 0.004), (0.022, 0.001),
                             (0.019, -0.0015), (0.016, -0.003)], trim, axis=(0, -1, 0), segs=40)
        kit.lathe(name, at, _roll(0.016, 0.013, -0.003), "rubber", axis=(0, -1, 0), segs=40)
        kit.lathe(name, at, [(0.013 * math.cos(a), -0.003 + 0.011 * math.sin(a)) for a in _steps(0, 90, 8)],
                  "cone_paper", axis=(0, -1, 0), segs=40)
        return 0.024
    outer, inner, cap = radius * 0.84, radius * 0.7, radius * 0.28
    # The cone stops short of the cabinet front behind the baffle.
    depth = min(0.7 * (inner - cap), 0.018)
    kit.lathe(name, at, [(radius, 0), (radius, 0.003), (radius - 0.003, 0.006), (outer + 0.002, 0.006), (outer, 0.004)],
              trim, axis=(0, -1, 0), segs=48)
    kit.lathe(name, at, _roll(outer, inner, 0.004), "rubber", axis=(0, -1, 0), segs=48)
    kit.lathe(name, at, [(inner + (cap - inner) * s, 0.004 - depth * s ** 0.85) for s in (0, 0.25, 0.5, 0.75, 1)],
              "cone_paper", axis=(0, -1, 0), segs=48)
    kit.lathe(name, at, [(cap * math.cos(a), 0.004 - depth + 0.45 * cap * math.sin(a)) for a in _steps(0, 90, 8)],
              "satin_black", axis=(0, -1, 0), segs=48)
    return (radius + outer) / 2


def _tonearm(kit, name, arm_z, record_top):
    """The tonearm in its own frame: pivot at the origin, pointing along -y."""
    reach = TURNTABLE["arm"]
    kit.bevel_box(name, (-0.014, -0.016, arm_z - 0.012), (0.014, 0.016, arm_z + 0.01), "black_metal", width=0.003,
                  segs=2)
    kit.tube(name, [(0, -0.016, arm_z), (0, -reach + 0.03, arm_z)], 0.0045, "aluminium", segs=16)
    kit.bevel_box(name, (-0.009, -reach - 0.018, arm_z - 0.004), (0.009, -reach + 0.03, arm_z + 0.003), "aluminium",
                  width=0.002, segs=2)
    kit.bar(name, (0.008, -reach - 0.012, arm_z + 0.001), (0.026, -reach - 0.004, arm_z + 0.009), (0, 0, 1), 0.004,
            0.002, "aluminium")
    kit.bevel_box(name, (-0.008, -reach - 0.013, record_top + 0.002), (0.008, -reach + 0.013, arm_z - 0.004),
                  "satin_black", width=0.0015, segs=1)
    kit.tube(name, [(0, 0.016, arm_z), (0, 0.075, arm_z)], 0.004, "black_metal", segs=12)
    kit.lathe(name, (0, 0.03, arm_z), [(0.0, 0.0), (0.017, 0.0), (0.019, 0.003), (0.019, 0.032), (0.017, 0.035),
                                       (0.0, 0.035)], "black_metal", axis=(0, 1, 0), segs=32)


def _arm_swing(dx, dy, reach, radius):
    """Degrees the arm swings in from rest to set the stylus `radius` from the spindle at (dx, dy) from the pivot."""
    return min((a / 10 for a in range(600)),
               key=lambda a: abs(math.hypot(-reach * math.sin(math.radians(a)) - dx,
                                            -reach * math.cos(math.radians(a)) - dy) - radius))


def _roll(outer, inner, h):
    """A half-roll surround from `outer` over the top to `inner`, standing on height h."""
    c, r = (outer + inner) / 2, (outer - inner) / 2
    return [(c + r * math.cos(a), h + r * math.sin(a)) for a in _steps(0, 180, 8)]


def _steps(a0, a1, n):
    """n + 1 angles in radians from a0 to a1 degrees."""
    return [math.radians(a0 + (a1 - a0) * i / n) for i in range(n + 1)]


def _cap_profile(k):
    """A pedestal's cap moulding: an ovolo under a fillet, `k` scaling its 6 cm height; u out, v up to the top at 0."""
    pts = [(0.0, -0.06), (0.004, -0.06)] + [(0.004 + 0.03 * math.sin(a), -0.06 + 0.03 * (1 - math.cos(a)))
                                             for a in _steps(0, 90, 6)[1:]]
    pts += [(0.034, -0.012), (0.04, -0.012), (0.04, 0.0), (0.0, 0.0)]
    return [(u * k, v * k) for u, v in pts]
