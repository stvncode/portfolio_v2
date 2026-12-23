"""Record Player Everywhere: a turntable on a white pedestal at the heart of a miniature house, cut open like a dolls'
house. Round the pedestal, walls cut to the house's roof line part four rooms at one-fifth scale: living room, kitchen,
bedroom and garden, each open to the visitors on its outer sides. From the pedestal's foot a cable runs into every room
to a speaker, a glowing sound wave riding along it, and each speaker's ring glows. A plaque on the turntable reads
"Live source: Record player".

Parts the browser can animate: turntable_record (spins on the spindle), wave_<room>_unbaked (the sound wave along a
cable, to travel or pulse) and glow_<room>_unbaked (a speaker's light, to switch on one by one), for room in living,
kitchen, bedroom and garden.
"""
import math

from . import parts

EXHIBIT_ID = "sendspin-line-in"

GLOW = [1.0, 0.55, 0.2]

# The house: half its side, the base board, wall thickness, eave and ridge heights over the floors, the roof's
# thickness and overhang, and the pedestal at its heart with the height of its top.
HALF, BOARD, WALL, EAVE, RIDGE, ROOF, OVERHANG = 1.3, 0.05, 0.03, 0.42, 0.62, 0.035, 0.06
FLOOR = BOARD + 0.004
CORE, TOP = 0.56, 0.78
CABLE_R, WAVE_R, WAVE_LIFT, WAVE_AMP, WAVE_LENGTH = 0.0035, 0.0022, 0.02, 0.01, 0.06


def build(kit, spec):
    kit.bevel_box("house", (-HALF, -HALF, 0), (HALF, HALF, BOARD), "walnut", width=0.006, segs=2)
    parts.pedestal(kit.at(0, 0, FLOOR), CORE, CORE, TOP - FLOOR, style="lacquer")
    _turntable(kit.at(0, 0, TOP))
    _walls(kit.at(0, 0, FLOOR))
    centre = (HALF + WALL / 2) / 2
    room_half = (HALF - WALL / 2) / 2
    # Each room's frame: its open sides face -y, the wall it shares across the house is at +y, and `side` is the
    # sign of x towards the other shared wall and the pedestal.
    for name, sx, sy, side, floor in (("living", -1, -1, 1, "parquet"), ("kitchen", 1, -1, -1, "tiles"),
                                      ("bedroom", -1, 1, -1, "carpet"), ("garden", 1, 1, 1, "lawn")):
        room = kit.at(sx * centre, sy * centre, FLOOR, 0 if sy < 0 else 180)
        room.box("house", (-room_half, -room_half, BOARD - FLOOR), (room_half, room_half, 0), f"{EXHIBIT_ID}_{floor}",
                 skip=("-z",))
        path = ROOMS[name](room, side, room_half)
        _cable(room, name, [(side * x, y) for x, y in path])


def _turntable(kit):
    """The turntable, its record spinning in its own part, with the plaque on its front."""
    parts.turntable(kit, "turntable")
    front = -parts.TURNTABLE["d"] / 2
    kit.bevel_box("plaque", (-0.17, front - 0.004, 0.053), (0.17, front + 0.001, 0.095), "aluminium", width=0.0015,
                  segs=1)
    kit.text("plaque", "Live source: Record player", (0, front - 0.004, 0.074), 0.022, "lacquer_black", depth=0.0015)


def _walls(kit):
    """The four walls that part the rooms, standing on the board, each cut to the roof line and capped with a slate
    roof: a door from the living room to the kitchen and a window from the bedroom onto the garden. The kit's origin is
    on the floors."""
    r0, r1, low = CORE / 2 - 0.02, HALF, BOARD - FLOOR
    door = [(0.67, low), (0.67, 0.3), (0.84, 0.3), (0.84, low)]
    window = [(0.62, 0.14), (0.62, 0.32), (0.92, 0.32), (0.92, 0.14)]
    walls = (((-1, 0), "wall_living", "wall_bedroom", None, None),
             ((1, 0), "render", "wall_kitchen", None, None),
             ((0, -1), "wall_kitchen", "wall_living", door, None),
             ((0, 1), "wall_bedroom", "render", None, window))
    for u, pos, neg, notch, hole in walls:
        outline = [(r0, low), *(notch or []), (r1, low), (r1, EAVE), (r0, RIDGE)]
        _prism(kit, "house", u, outline, [hole] if hole else [], WALL, f"{EXHIBIT_ID}_{pos}", f"{EXHIBIT_ID}_{neg}",
               "trim", skip=lambda p, q: p[1] == q[1] == low or p[0] == q[0] == r0)
        slope = (RIDGE - EAVE) / (r1 - r0)
        eave = EAVE - OVERHANG * slope
        roof = [(r0, RIDGE), (r1 + OVERHANG, eave), (r1 + OVERHANG, eave + ROOF), (r0, RIDGE + ROOF)]
        mat = f"{EXHIBIT_ID}_slate"
        _prism(kit, "house", u, roof, [], WALL + 0.024, mat, mat, mat, skip=lambda p, q: p[0] == q[0] == r0)


def _living(room, side, half):
    """Sofa on a rug facing a coffee table, a tower speaker in the far corner."""
    room.box("living", (-0.43, -0.09, 0), (0.19, 0.33, 0.003), f"{EXHIBIT_ID}_carpet", skip=("-z",))
    _sofa(room.at(side * -0.12, half - 0.1, 0))
    table = room.at(side * -0.12, 0.13, 0)
    table.bevel_box("living", (-0.11, -0.06, 0.068), (0.11, 0.06, 0.08), "walnut", width=0.003, segs=1)
    for lx in (-0.095, 0.095):
        for ly in (-0.045, 0.045):
            table.box("living", (lx - 0.005, ly - 0.005, 0.003), (lx + 0.005, ly + 0.005, 0.068), "walnut",
                      skip=("-z", "+z"))
    _speaker(room.at(side * -0.5, 0.5, 0), "living", 0.05, 0.21, 0.05, "walnut")
    return [(0.5, 0.4), (0.42, 0.34), (0.1, 0.37), (-0.3, 0.38), (-0.44, 0.46), (-0.47, 0.5)]


def _kitchen(room, side, half):
    """A run of white cabinets under a marble top with wall cupboards above, a round table and two stools."""
    run = room.at(side * -0.16, half - 0.06, 0)
    run.box("kitchen", (-0.46, -0.05, 0), (0.46, 0.06, 0.015), "satin_black", skip=("-z",))
    run.bevel_box("kitchen", (-0.46, -0.06, 0.015), (0.46, 0.06, 0.17), "lacquer_white", width=0.002, segs=1)
    run.bevel_box("kitchen", (-0.47, -0.067, 0.17), (0.47, 0.062, 0.178), "marble", width=0.002, segs=1)
    run.bevel_box("kitchen", (-0.12, -0.045, 0.178), (0.0, 0.04, 0.18), "lacquer_black", width=0.001, segs=1)
    run.bevel_box("kitchen", (-0.46, -0.005, 0.27), (0.46, 0.06, 0.38), "lacquer_white", width=0.002, segs=1)
    for i in range(1, 6):
        x = -0.46 + 0.92 * i / 6
        run.box("kitchen", (x - 0.001, -0.0608, 0.02), (x + 0.001, -0.0602, 0.165), "satin_black", skip=("+y",))
    table = room.at(side * -0.1, -0.12, 0)
    table.lathe("kitchen", (0, 0, 0), [(0.0, 0.0), (0.055, 0.0), (0.055, 0.006), (0.012, 0.012), (0.012, 0.142),
                                       (0.14, 0.142), (0.14, 0.152), (0.0, 0.152)], "walnut", segs=40)
    for angle in (35, 215):
        a = math.radians(angle)
        table.lathe("kitchen", (0.2 * math.cos(a), 0.2 * math.sin(a), 0),
                    [(0.0, 0.0), (0.03, 0.0), (0.03, 0.004), (0.006, 0.008), (0.006, 0.09), (0.035, 0.09),
                     (0.035, 0.1), (0.0, 0.1)], "black_metal", segs=24)
    _speaker(room.at(side * -0.52, 0.38, 0), "kitchen", 0.045, 0.16, 0.045, "lacquer_white")
    return [(0.5, 0.4), (0.4, 0.33), (0.0, 0.4), (-0.4, 0.41), (-0.49, 0.38)]


def _bedroom(room, side, half):
    """A walnut bed made up in linen with a blue throw, a nightstand and a small speaker by the window wall."""
    bed = room.at(side * -0.15, half - 0.22, 0)
    bed.bevel_box("bedroom", (-0.17, -0.22, 0.012), (0.17, 0.22, 0.055), "walnut", width=0.004, segs=2)
    for lx in (-0.15, 0.15):
        for ly in (-0.2, 0.2):
            bed.box("bedroom", (lx - 0.008, ly - 0.008, 0), (lx + 0.008, ly + 0.008, 0.012), "walnut", skip=("-z",))
    bed.bevel_box("bedroom", (-0.16, -0.21, 0.055), (0.16, 0.21, 0.095), f"{EXHIBIT_ID}_linen", width=0.008, segs=2)
    bed.bevel_box("bedroom", (-0.165, -0.215, 0.07), (0.165, 0.07, 0.1), f"{EXHIBIT_ID}_throw", width=0.006, segs=2)
    for lx in (-0.075, 0.075):
        bed.bevel_box("bedroom", (lx - 0.065, 0.1, 0.095), (lx + 0.065, 0.19, 0.122), f"{EXHIBIT_ID}_linen",
                      width=0.01, segs=2)
    bed.bevel_box("bedroom", (-0.18, 0.2, 0.0), (0.18, 0.225, 0.2), "walnut", width=0.004, segs=2)
    stand = room.at(side * -0.42, half - 0.05, 0)
    stand.bevel_box("bedroom", (-0.04, -0.035, 0.0), (0.04, 0.035, 0.09), "walnut", width=0.003, segs=1)
    stand.box("bedroom", (-0.03, -0.0356, 0.05), (0.03, -0.035, 0.052), "satin_black", skip=("+y",))
    _speaker(room.at(side * -0.5, 0.2, 0), "bedroom", 0.045, 0.13, 0.045, "walnut")
    return [(0.5, 0.4), (0.4, 0.3), (0.15, 0.1), (-0.2, 0.08), (-0.42, 0.15), (-0.47, 0.2)]


def _garden(room, side, half):
    """A lawn with stepping stones up to a clipped box ball in a terracotta pot, a bench and a black outdoor speaker."""
    for x, y in ((-0.5, -0.12), (-0.46, 0.05), (-0.49, 0.22)):
        room.bevel_box("garden", (side * x - 0.05, y - 0.05, 0.0), (side * x + 0.05, y + 0.05, 0.006), "marble",
                       width=0.002, segs=1)
    pot = (side * -0.42, 0.42, 0)
    room.lathe("garden", pot, [(0.0, 0.0), (0.05, 0.0), (0.06, 0.07), (0.066, 0.072), (0.066, 0.082), (0.058, 0.082),
                               (0.058, 0.075), (0.0, 0.075)], f"{EXHIBIT_ID}_terracotta", segs=28)
    ball = [(0.085 * math.sin(a), 0.155 - 0.085 * math.cos(a)) for a in (math.pi * i / 12 for i in range(13))]
    room.lathe("garden", pot, ball, f"{EXHIBIT_ID}_box", segs=24)
    bench = room.at(side * 0.2, -0.38, 0)
    for i in range(4):
        y = -0.03 + i * 0.02
        bench.bevel_box("garden", (-0.13, y - 0.008, 0.07), (0.13, y + 0.008, 0.078), "walnut", width=0.002, segs=1)
    for lx in (-0.1, 0.1):
        bench.box("garden", (lx - 0.006, -0.04, 0.0), (lx + 0.006, 0.04, 0.07), "black_metal", skip=("-z",))
    _speaker(room.at(side * -0.5, -0.45, 0), "garden", 0.05, 0.18, 0.05, "satin_black")
    return [(0.5, 0.4), (0.38, 0.25), (0.1, -0.05), (-0.3, -0.3), (-0.47, -0.45)]


ROOMS = {"living": _living, "kitchen": _kitchen, "bedroom": _bedroom, "garden": _garden}


def _sofa(kit):
    """A two-seat sofa on walnut feet, 2.1 m at one-fifth scale, facing -y."""
    fabric = f"{EXHIBIT_ID}_sofa"
    for lx in (-0.19, 0.19):
        for ly in (-0.07, 0.07):
            kit.box("living", (lx - 0.006, ly - 0.006, 0.003), (lx + 0.006, ly + 0.006, 0.022), "walnut",
                    skip=("-z", "+z"))
    kit.bevel_box("living", (-0.21, -0.09, 0.022), (0.21, 0.09, 0.07), fabric, width=0.006, segs=2)
    for lx in (-0.085, 0.085):
        kit.bevel_box("living", (lx - 0.083, -0.088, 0.07), (lx + 0.083, 0.04, 0.095), fabric, width=0.01, segs=2)
    kit.bevel_box("living", (-0.21, 0.04, 0.07), (0.21, 0.09, 0.16), fabric, width=0.012, segs=2)
    for lx in (-0.19, 0.19):
        kit.bevel_box("living", (lx - 0.02, -0.09, 0.07), (lx + 0.02, 0.09, 0.115), fabric, width=0.01, segs=2)


def _speaker(kit, room, w, h, d, body):
    """A floor-standing speaker at the house's scale on a black plinth: woofer and tweeter on a black baffle, the woofer
    ringed with light in the room's glow part."""
    kit.box(room, (-w / 2 - 0.004, -d / 2 - 0.004, 0), (w / 2 + 0.004, d / 2 + 0.004, 0.008), "satin_black",
            skip=("-z",))
    kit.bevel_box(room, (-w / 2, -d / 2, 0.008), (w / 2, d / 2, h), body, width=0.002, segs=1)
    front = -d / 2 - 0.0015
    kit.box(room, (-w / 2 + 0.003, front, 0.012), (w / 2 - 0.003, -d / 2, h - 0.004), "satin_black", skip=("+y",))
    woofer, wz = w * 0.36, h * 0.3
    tweeter, tz = w * 0.16, h - w * 0.4
    kit.lathe(room, (0, front, wz), [(woofer, 0.0), (woofer, 0.002), (woofer * 0.35, 0.0006), (woofer * 0.3, 0.0012),
                                     (0.0, 0.0022)], "cone_paper", axis=(0, -1, 0), segs=24)
    kit.lathe(room, (0, front, tz), [(tweeter, 0.0), (tweeter, 0.001)] +
              [(tweeter * 0.8 * math.cos(a), 0.001 + tweeter * 0.5 * math.sin(a)) for a in (0.0, 0.6, 1.1, 1.5708)],
              "black_metal", axis=(0, -1, 0), segs=20)
    kit.lathe(f"glow_{room}", (0, front, wz), [(woofer + 0.0025, 0.0), (woofer + 0.0025, 0.0016),
                                               (woofer - 0.0004, 0.0016), (woofer - 0.0004, 0.0)],
              f"{EXHIBIT_ID}_glow", axis=(0, -1, 0), segs=32)
    kit.lamp((0, front - 0.03, wz), 1.5, GLOW, radius=0.02)


def _cable(kit, room, path):
    """A cable lying on the floor along a smooth curve through `path`, with a glowing sound wave riding over it."""
    kit.tube(room, [(x, y, CABLE_R) for x, y in _spline(path, 0.015)], CABLE_R, "rubber", segs=8)
    pts = _spline(path, WAVE_LENGTH / 8)
    wave, s = [], 0.0
    for i, (x, y) in enumerate(pts):
        if i:
            s += math.hypot(x - pts[i - 1][0], y - pts[i - 1][1])
        wave.append((x, y, WAVE_LIFT + WAVE_AMP * math.sin(2 * math.pi * s / WAVE_LENGTH)))
    kit.tube(f"wave_{room}", wave, WAVE_R, f"{EXHIBIT_ID}_wave", segs=6)


def _spline(points, step):
    """A Catmull-Rom curve through 2D points, sampled about `step` apart."""
    ext = [points[0], *points, points[-1]]
    out = []
    for i in range(1, len(ext) - 2):
        p0, p1, p2, p3 = ext[i - 1], ext[i], ext[i + 1], ext[i + 2]
        n = max(1, round(math.dist(p1, p2) / step))
        for k in range(n):
            t = k / n
            out.append(tuple(0.5 * (2 * p1[j] + (p2[j] - p0[j]) * t + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t * t
                                    + (3 * p1[j] - p0[j] - 3 * p2[j] + p3[j]) * t ** 3) for j in range(2)))
    out.append(points[-1])
    return out


def _prism(kit, part, u, outline, holes, t, pos, neg, edge, skip):
    """Extrudes an (r, z) outline with holes `t` thick across the vertical plane through the origin along the
    horizontal direction u: `pos` on the side to u's left, `neg` on its right, `edge` round the edges `skip` keeps."""
    n = (-u[1], u[0])

    def at(r, z, s):
        return (u[0] * r + n[0] * s, u[1] * r + n[1] * s, z)
    for side, mat in ((t / 2, pos), (-t / 2, neg)):
        kit.plate(part, [at(r, z, side) for r, z in outline], [[at(r, z, side) for r, z in h] for h in holes], mat,
                  (n[0] * side, n[1] * side, 0))
    for loop, sign in ((outline, 1), *((h, -1) for h in holes)):
        area = sum(p[0] * q[1] - q[0] * p[1] for p, q in zip(loop, loop[1:] + loop[:1]))
        k = sign * (1 if area > 0 else -1)
        for p, q in zip(loop, loop[1:] + loop[:1]):
            if skip(p, q):
                continue
            dr, dz = q[0] - p[0], q[1] - p[1]
            normal = (u[0] * dz * k, u[1] * dz * k, -dr * k)
            kit.face(part, [at(*p, -t / 2), at(*q, -t / 2), at(*q, t / 2), at(*p, t / 2)], edge, normal)
