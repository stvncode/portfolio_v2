"""Beat-Matched Smart Fades: two turntables at the ends of a long low plinth, their grooves glowing amber and blue, with
a mixer between them. Overhead, an opal light rod on three brushed masts runs from one deck to the other, amber over
the outgoing deck and blue over the incoming one. Two waveform ribbons of softly lit acrylic, one amber and one blue,
hang from it on fine wires: the outgoing track fades out as the incoming one swells, their beats lined up.

Parts the browser can animate: deck_a_record / deck_b_record with their glowing rings in *_record_unbaked (spin on the
spindle), beam_a_unbaked / beam_b_unbaked (the two halves of the light, to crossfade), ribbon_a_unbaked /
ribbon_b_unbaked with their wires (slide along x into alignment) and mixer_fader_unbaked (the crossfader cap).
"""
import math
import random

from . import parts

EXHIBIT_ID = "smart-fades-beat-matching"

AMBER = [1.0, 0.42, 0.1]
BLUE = [0.16, 0.42, 1.0]
# Heights for a free top with room above it; a lower ceiling scales them down together.
BEAM_Z, RIBBON_Z, RIBBON_HALF = 1.35, 0.82, 0.28
BEAM_R, MAST_R = 0.011, 0.014
# Gap from the plinth's ends to the decks, and from its front to them.
EDGE, FRONT = 0.06, 0.2
# Ribbon sheet thickness, sample spacing, the thinnest line a silent stretch leaves, and its sideways sway.
SHEET, STEP, SILENT, SWAY = 0.003, 0.005, 0.004, 0.015
BEATS = 16
GLOW_RINGS = 7


def build(kit, spec):
    # The spec's size is the free top along the piece's own x and y, whatever its heading.
    w, d = spec["size"]
    k = min(1.0, (kit.max_height - 0.05) / BEAM_Z)
    beam_z, ribbon_z, ribbon_half = BEAM_Z * k, RIBBON_Z * k, RIBBON_HALF * k
    deck_x = w / 2 - EDGE - parts.TURNTABLE["w"] / 2
    deck_y = -d / 2 + FRONT + parts.TURNTABLE["d"] / 2
    mast_y = d / 2 - 0.12

    for deck, x, glow in (("a", -deck_x, AMBER), ("b", deck_x, BLUE)):
        tt = parts.turntable(kit.at(x, deck_y, 0), f"deck_{deck}", label=f"{EXHIBIT_ID}_label_{deck}")
        sx, sy = tt["spindle"]
        _glow_rings(kit.at(x + sx, deck_y + sy, tt["record_top"]), f"deck_{deck}_record",
                    f"{EXHIBIT_ID}_grooves_{deck}")
        kit.lamp((x + sx, deck_y + sy, tt["record_top"] + 0.12), 3.0, glow, radius=0.1)
        _mast(kit, x, mast_y, beam_z, -0.03)
    _mast(kit, 0, mast_y, beam_z, -0.04, sleeve=0.08)
    _mixer(kit.at(0, deck_y, 0))

    # The light rod, in two halves meeting in the middle mast's sleeve.
    for deck, sign, glow in (("a", -1, AMBER), ("b", 1, BLUE)):
        kit.tube(f"beam_{deck}", [(sign * 0.03, mast_y, beam_z), (sign * deck_x, mast_y, beam_z)], BEAM_R,
                 f"{EXHIBIT_ID}_beam_{deck}", up=(0, 0, 1), segs=20)
        kit.lamp((sign * deck_x / 2, mast_y - 0.05, beam_z - 0.03), 6.0, glow, radius=0.15)

    x0, x1 = -deck_x + 0.07, deck_x - 0.07
    rng = random.Random(29)
    out = [_level(t, rng, off_beat=0.0) * math.cos(math.pi / 2 * _ease(t)) for t in _samples(x0, x1)]
    into = [_level(t, rng, off_beat=0.22) * math.sin(math.pi / 2 * _ease(t)) for t in _samples(x0, x1)]
    for name, mat, y, levels in (("ribbon_a", f"{EXHIBIT_ID}_wave_a", mast_y - 0.04, out),
                                 ("ribbon_b", f"{EXHIBIT_ID}_wave_b", mast_y + 0.04, into)):
        tops = _ribbon(kit, name, mat, x0, x1, y, ribbon_z, [max(SILENT, ribbon_half * v) for v in levels])
        for t in (0.18, 0.82):
            x, sway_y, top = tops(t)
            kit.tube(name, [(x, mast_y, beam_z - BEAM_R), (x, sway_y, top + 0.006)], 0.0007, "chrome",
                     up=(1, 0, 0), segs=6)
            kit.lathe(name, (x, sway_y, top), [(0.0, 0.0), (0.0025, 0.0), (0.0025, 0.008), (0.0, 0.008)], "chrome",
                      segs=12)
            kit.lathe(name, (x - 0.007, mast_y, beam_z), _sleeve(BEAM_R + 0.0015, 0.014), "chrome", axis=(1, 0, 0),
                      segs=20)


def _glow_rings(kit, part, mat):
    """Thin glowing rings laid over the record's grooves round the kit's origin, a hair above the vinyl."""
    inner, outer = parts.LP["runout"] + 0.008, parts.LP["radius"] - parts.LP["leadin"] - 0.006
    for i in range(GLOW_RINGS):
        r = inner + (outer - inner) * i / (GLOW_RINGS - 1)
        kit.lathe(part, (0, 0, 0.0001), [(r + 0.0006, 0.0), (r - 0.0006, 0.0)], mat, segs=72)


def _mast(kit, x, y, beam_z, start, sleeve=0.06):
    """A brushed aluminium mast on a round foot, with the sleeve that clamps the light rod, `sleeve` long from `start`
    along x."""
    kit.lathe("masts", (x, y, 0), [(0.0, 0.0), (0.072, 0.0), (0.074, 0.002), (0.074, 0.01), (0.07, 0.013),
                                   (MAST_R + 0.003, 0.013), (MAST_R, 0.017)], "aluminium", segs=40)
    kit.tube("masts", [(x, y, 0.015), (x, y, beam_z - 0.02)], MAST_R, "aluminium", up=(1, 0, 0), segs=20)
    kit.lathe("masts", (x + start, y, beam_z), _sleeve(0.02, sleeve), "aluminium", axis=(1, 0, 0), segs=28)


def _mixer(kit):
    """A two-channel mixer at real size, on the kit's origin: satin body, brushed face, EQ knobs, channel faders, level
    meters and the crossfader, whose cap is its own part so it can slide."""
    w, d, h = 0.25, 0.32, 0.095
    kit.bevel_box("mixer", (-w / 2, -d / 2, 0.012), (w / 2, d / 2, h), "satin_black", width=0.006, segs=3)
    for sx in (-1, 1):
        for sy in (-1, 1):
            kit.lathe("mixer", (sx * (w / 2 - 0.03), sy * (d / 2 - 0.03), 0),
                      [(0.0, 0.0), (0.014, 0.0), (0.015, 0.002), (0.015, 0.012), (0.0, 0.012)], "rubber", segs=16)
    top = h + 0.003
    kit.bevel_box("mixer_face", (-w / 2 + 0.008, -d / 2 + 0.008, h), (w / 2 - 0.008, d / 2 - 0.008, top),
                  "aluminium", width=0.0015, segs=1)
    for cx in (-0.065, 0.065):
        for row, ky in enumerate((0.115, 0.075, 0.035, -0.005)):
            r = 0.011 if row == 0 else 0.0095
            kit.lathe("mixer_knobs", (cx, ky, top), [(0.0, 0.0), (r, 0.0), (r, 0.012), (r - 0.002, 0.015),
                                                     (0.0, 0.015)], "black_metal", segs=20)
        kit.box("mixer", (cx - 0.003, -0.11, top), (cx + 0.003, -0.03, top + 0.0005), "rubber", skip=("-z",))
        kit.bevel_box("mixer_knobs", (cx - 0.008, -0.062, top), (cx + 0.008, -0.048, top + 0.016), "chrome",
                      width=0.002, segs=1)
    for mx in (-0.02, 0.02):
        for i in range(8):
            z = top + 0.0005
            kit.box("mixer_meter", (mx - 0.004, 0.005 + i * 0.011, top), (mx + 0.004, 0.013 + i * 0.011, z),
                    f"{EXHIBIT_ID}_led", skip=("-z",))
    kit.box("mixer", (-0.06, -0.135, top), (0.06, -0.129, top + 0.0005), "rubber", skip=("-z",))
    kit.bevel_box("mixer_fader", (-0.008, -0.14, top), (0.008, -0.124, top + 0.016), "chrome", width=0.002, segs=1)


def _ribbon(kit, name, mat, x0, x1, y, zc, halves):
    """A thin waveform from x0 to x1, mirrored about height zc with the given half-heights, swaying gently in
    depth round y. Returns a lookup from a share of the span to (x, y, top height) there."""
    n = len(halves) - 1
    xs = [x0 + (x1 - x0) * i / n for i in range(n + 1)]
    ys = [y + SWAY * math.sin(2.5 * math.pi * i / n) for i in range(n + 1)]
    fronts, backs = [], []
    for i in range(n + 1):
        a, b = max(i - 1, 0), min(i + 1, n)
        tx, ty = xs[b] - xs[a], ys[b] - ys[a]
        length = math.hypot(tx, ty)
        nx, ny = ty / length * SHEET / 2, -tx / length * SHEET / 2
        fronts.append((xs[i] + nx, ys[i] + ny))
        backs.append((xs[i] - nx, ys[i] - ny))
    for i in range(n):
        j = i + 1
        lo_i, hi_i, lo_j, hi_j = zc - halves[i], zc + halves[i], zc - halves[j], zc + halves[j]
        f_i, f_j, b_i, b_j = fronts[i], fronts[j], backs[i], backs[j]
        out = (fronts[i][0] - backs[i][0], fronts[i][1] - backs[i][1], 0)
        kit.face(name, [(*f_i, lo_i), (*f_j, lo_j), (*f_j, hi_j), (*f_i, hi_i)], mat, out)
        kit.face(name, [(*b_i, lo_i), (*b_i, hi_i), (*b_j, hi_j), (*b_j, lo_j)], mat, (-out[0], -out[1], 0))
        kit.face(name, [(*f_i, hi_i), (*f_j, hi_j), (*b_j, hi_j), (*b_i, hi_i)], mat, (0, 0, 1))
        kit.face(name, [(*f_i, lo_i), (*b_i, lo_i), (*b_j, lo_j), (*f_j, lo_j)], mat, (0, 0, -1))
    for i, sign in ((0, -1), (n, 1)):
        kit.face(name, [(*fronts[i], zc - halves[i]), (*backs[i], zc - halves[i]), (*backs[i], zc + halves[i]),
                        (*fronts[i], zc + halves[i])], mat, (sign, 0, 0))

    def tops(t):
        i = round(t * n)
        return xs[i], ys[i], zc + halves[i]
    return tops


def _samples(x0, x1):
    """Shares of the span, one per ribbon sample."""
    n = max(2, round((x1 - x0) / STEP))
    return [i / n for i in range(n + 1)]


def _level(t, rng, off_beat):
    """A track's level at share t: a kick on every beat, an off-beat bass for the incoming track and some hats."""
    phase = (t * BEATS) % 1.0
    kick = math.exp(-7 * phase) * (1.0 if int(t * BEATS) % 4 == 0 else 0.8)
    bass = off_beat * math.exp(-10 * abs(phase - 0.5))
    return min(1.0, 0.2 + 0.55 * kick + bass + 0.22 * rng.random())


def _ease(t):
    """The crossfade's progress at share t: none for the first tenth, all by the last."""
    u = min(1.0, max(0.0, (t - 0.1) / 0.8))
    return u * u * (3 - 2 * u)


def _sleeve(r, length):
    """A closed cylinder profile along a lathe axis."""
    return [(0.0, 0.0), (r, 0.0), (r, length), (0.0, length)]
