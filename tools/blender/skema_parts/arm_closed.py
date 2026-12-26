"""The closed robot arm: hollow pieces with the motors, the gears and the cables inside.

Every joint is one part, a drum with a geared NEMA 17 motor in it: 39 mm of motor and a 41 mm planetary gearbox,
10 to 1, as sold for small robot arms (StepperOnline 17HS15-1684D-HG10-AR3). The other pieces are shapes of Skema.

Every number here is in millimetres. The joints lie across the arm, so seen from above (Z of the arm, 0 is the
middle of the base and of the tool):

    tool and forearm  -22 .. 22    elbow joint  112 .. 22    upper arm  60 .. 108    shoulder joint  -30 .. 60
"""
import math

import bmesh
from mathutils import Vector

from .arm import BACK, DOWN, FORE, FRONT, UPPER, _meta, _mount, _ring, _seat, _start
from .common import MM, PITCH, MeshBuilder
from .materials import emit_material, principled, textured
from .motion import NEMA_PLUG, curved_label
from .module import side_pin
from .texture2d import label_texture

#: Outside of a joint, its length, and the hole and outside of a collar round it.
DRUM, LENGTH, HOLE, COLLAR = 31.0, 90.0, 32.0, 37.0
#: Foot of the base joint, and of the piece on top of it.
BASE_FLOOR = 8.0
SHOULDER = 158.0 - (BASE_FLOOR + LENGTH)
SHOULDER_REAR = -30.0
FORE_HALF = 22.0
UPPER_THICK = 48.0
ELBOW_REAR = 52.0
#: The hinge of the tool over the face of its magnet.
TOOL = 62.0

SILVER, DARK, BLACK, STEEL, HOLE_MAT = "M_Shell_Silver", "M_Aluminium", "M_Plastic_Black", "M_Metal_Steel", "M_Hole"

COILS = NEMA_PLUG["pins"]
TOOL_LINES = ["TOOL_PLUS", "TOOL_MINUS"]


def _lines(first):
    return [f"J{j}_{c}" for j in range(first, 4) for c in COILS] + TOOL_LINES


#: A piece without a motor passes every wire on; a joint takes the first motor's and moves the others up.
THROUGH = {line: line for line in _lines(1)}
JOINT_CABLE = {**{f"J{j}_{c}": f"J{j + 1}_{c}" for j in (1, 2) for c in COILS}, **{t: t for t in TOOL_LINES}}


# --------------------------------------------------------------------------- shapes

def _begin(part_id):
    principled(SILVER, "#cdd2d9", 0.35, 0.38)
    return _start(part_id)


def _round(points, radii, steps=4):
    """The outline with some of its corners rounded: {index: radius}."""
    out = []
    for i, p in enumerate(points):
        r = radii.get(i)
        if not r:
            out.append(p)
            continue
        p, a, b = Vector(p), Vector(points[i - 1]), Vector(points[(i + 1) % len(points)])
        u, v = (a - p).normalized(), (b - p).normalized()
        half = u.angle(v) / 2
        far = r / math.tan(half)
        mid = p + (u + v).normalized() * (r / math.sin(half))
        s, e = p + u * far - mid, p + v * far - mid
        turn = s.angle_signed(e)
        for k in range(steps + 1):
            t = -turn * k / steps
            out.append((mid.x + s.x * math.cos(t) - s.y * math.sin(t), mid.y + s.x * math.sin(t) + s.y * math.cos(t)))
    return out


def _skin(mb, rings, mat, closed=True):
    """Faces between rings of points. A sharp bend from one ring to the next stays sharp."""
    idx, n = mb._slot(mat), len(rings[0])
    make = lambda ring: [mb.bm.verts.new(Vector(p) * MM) for p in ring]
    low = make(rings[0])
    for i in range(1, len(rings)):
        high = make(rings[i])
        for k in range(n if closed else n - 1):
            m = (k + 1) % n
            quad = [low[k], low[m], high[m], high[k]]
            if len({tuple(round(c, 7) for c in v.co) for v in quad}) < 3:
                continue
            f = mb.bm.faces.new(quad)
            f.material_index, f.smooth = idx, True
        if i + 1 < len(rings):
            a, b, c = (Vector(r[0]) for r in rings[i - 1:i + 2])
            sharp = (b - a).length > 1e-6 and (c - b).length > 1e-6 and (b - a).angle(c - b) > math.radians(28)
            low = make(rings[i]) if sharp else high


def _lathe(mb, outline, mat, at=(0, 0, 0), axis="z", segments=56):
    """Turns an outline of (radius, height), going up on the outside, round the Z or the Y axis."""
    rings = []
    for r, h in outline:
        ring = []
        for k in range(segments):
            a = 2 * math.pi * k / segments
            x, y = max(r, 0.001) * math.cos(a), max(r, 0.001) * math.sin(a)
            ring.append((at[0] + x, at[1] + y, at[2] + h) if axis == "z" else (at[0] + x, at[1] - h, at[2] + y))
        rings.append(ring)
    _skin(mb, rings, mat)


def _solid(mb, r, z0, z1, mat, bevel, **kw):
    _lathe(mb, _round([(0, z0), (r, z0), (r, z1), (0, z1)], {1: bevel, 2: bevel}), mat, **kw)


def _tube(mb, inner, outer, z0, z1, mat, bevel=2.0, **kw):
    pts = _round([(inner, z0), (outer, z0), (outer, z1), (inner, z1)], {1: bevel, 2: bevel})
    _lathe(mb, pts + [pts[0]], mat, **kw)


def _oval(w, t, corner, n=48):
    """A rectangle of 2w x 2t with round corners, as n points."""
    pts = []
    for k in range(n):
        a = 2 * math.pi * (k + 0.5) / n
        cx, cy = math.copysign(w - corner, math.cos(a)), math.copysign(t - corner, math.sin(a))
        pts.append((cx + corner * math.cos(a), cy + corner * math.sin(a)))
    return pts


def _cap(mb, r, z, up=1, at=(0, 0), screws=0):
    """The lid at the end of a drum: a thin dark line round it, and its screws."""
    x, y = at
    mb.cylinder((x, y, z + up * 0.02), r, 0.1, DARK, segments=64, smooth=False)
    mb.cylinder((x, y, z + up * 0.12), r - 0.9, 0.3, SILVER, segments=64, smooth=False)
    for i in range(screws):
        a = 2 * math.pi * (i + 0.5) / screws
        sx, sy = x + (r - 6) * math.cos(a), y + (r - 6) * math.sin(a)
        mb.cylinder((sx, sy, z + up * 0.3), 1.9, 0.12, STEEL, segments=16, smooth=False)
        mb.cylinder((sx, sy, z + up * 0.38), 1.0, 0.06, HOLE_MAT, segments=6, smooth=False)


def _socket(mb, x, ys, z, out=-1):
    """A white socket with its pins in a row along Y, open to -X (or +X with out=1). Returns the tips of the pins."""
    w = len(ys) * PITCH + 2.4
    y = (ys[0] + ys[-1]) / 2
    mb.box((x - out, y, z), (2.0, w, 5.8), "M_Plastic_White")
    mb.box((x + out * 0.02, y, z), (0.06, w - 1.4, 4.4), BLACK)
    for yy in ys:
        mb.box((x + out * 0.1, yy, z), (0.4, 0.64, 0.64), "M_Metal_Gold")
    return [(x + out * 0.3, yy, z) for yy in ys]


# --------------------------------------------------------------------------- parts

def build_joint(part_id="arm_joint_nema17", tex_dir=None):
    col, root, mb = _begin(part_id)
    top = LENGTH - 4.0
    _lathe(mb, _round([(0, 0), (DRUM, 0), (DRUM, top), (0, top)], {1: 5.0, 2: 1.2}), SILVER)
    _cap(mb, 23.0, 0.0, up=-1, screws=4)
    for z in (62.0, top - 5.0):
        _tube(mb, DRUM - 0.5, DRUM + 0.04, z, z + 0.8, DARK, bevel=0.01)
    ys = [(1.5 - i) * PITCH for i in range(4)]
    contacts = _socket(mb, -DRUM - 0.4, ys, 16.0)
    img = label_texture(f"{part_id}_label", 26.0, 12.0, ["ARM JOINT", "NEMA 17   10 : 1"], tex_dir,
                        bg="#2a2b2e", fg="#e8eaec", px=256)
    textured(f"M_{part_id}_Label", img, 0.0, 0.5)
    curved_label(mb, DRUM, 34.0, 26.0, 12.0, f"M_{part_id}_Label")
    mb.build(col, root)
    out = MeshBuilder("anim_output")
    _lathe(out, _round([(0, top + 0.4), (28.0, top + 0.4), (28.0, LENGTH), (0, LENGTH)], {2: 0.6}), DARK)
    for i in range(6):
        a = math.pi * (i + 0.5) / 3
        out.cylinder((21 * math.cos(a), 21 * math.sin(a), LENGTH + 0.02), 1.7, 0.06, HOLE_MAT, segments=16, smooth=False)
    out.cylinder((0, 0, LENGTH + 0.02), 8.0, 0.06, HOLE_MAT, segments=32, smooth=False)
    out.box((24.0, 0, LENGTH + 0.02), (6.0, 1.6, 0.1), "M_Plastic_Yellow")
    out.build(col, root, origin_mm=(0, 0, top), skema_anim="rotate", axis="z")
    for pid, c in zip(COILS, contacts):
        side_pin(col, root, pid, c, "-x")
    return root, dict(
        category="actuators", name="Robot arm joint (NEMA 17 with gears)", budget="module", fidelity="behavioural",
        plug=NEMA_PLUG, gear=10, cable=JOINT_CABLE,
        pins=[{"id": i, "label": lb, "type": "passive"}
              for i, lb in zip(COILS, ("A+ (black)", "A- (green)", "B+ (red)", "B- (blue)"))],
        mount={"header": "arm_joint", "headerPins": COILS, "pinMap": {c: f"J1_{c}" for c in COILS}},
        seats=[_seat("arm_flange", y=LENGTH, turns=True)],
        properties={"steps_per_turn": 200, "coil_a": 1.68, "holding_ncm": 39, "gear_ratio": 10},
        description="A closed joint of a robot arm. Inside are a stepper motor and a planetary gearbox in one piece: "
                    "10 turns of the motor are one turn of the joint, with almost ten times the force. It needs a "
                    "stepper driver such as the A4988 or a CNC shield.",
        limits=["Buy it as a geared stepper motor: NEMA 17, 39 mm long, with a 10 to 1 planetary gearbox of 41 mm. "
                "The housing round it is a shape of Skema that you would print.",
                "The gearbox of the real one takes 3.5 N·m at most. Skema does not check the load.",
                "It loses steps above about 10 turns of the motor a second, not under a load."])


def build_base(part_id="arm_closed_base", tex_dir=None):
    col, root, mb = _begin(part_id)
    outline = _oval(75.0, 75.0, 14.0, n=64)
    small = _oval(74.0, 74.0, 13.0, n=64)
    _skin(mb, [[(x, y, z) for x, y in o] for o, z in
               ((outline, 0.0), (outline, BASE_FLOOR - 1.0), (small, BASE_FLOOR))], SILVER)
    for z in (0.0, BASE_FLOOR):
        f = mb.bm.faces.new([mb.bm.verts.new(Vector((x, y, z)) * MM) for x, y in (outline if z == 0 else small)])
        f.material_index = mb._slot(SILVER)
        if z == 0:
            f.normal_flip()
    for x, y in ((62, 62), (62, 0), (62, -62), (0, 62), (0, -62), (-62, 62), (-62, -62)):
        mb.cylinder((x, y, BASE_FLOOR + 0.02), 4.6, 0.08, DARK, segments=28, smooth=False)
        mb.cylinder((x, y, BASE_FLOOR + 0.07), 3.2, 0.08, HOLE_MAT, segments=24, smooth=False)
    foot = _round([(56.0, BASE_FLOOR), (56.0, BASE_FLOOR + 5), (43.0, 30.0), (43.0, 36.0), (38.0, 36.0)],
                  {1: 2.0, 2: 6.0, 3: 1.5})
    _lathe(mb, foot, SILVER)
    rim = BASE_FLOOR + LENGTH - 1.0
    _lathe(mb, [(39.0, 35.0), (39.0, rim - 8)], BLACK)
    for i in range(12):  # the clamps of the dark ring
        a = 2 * math.pi * (i + 0.5) / 12
        for z, h in ((46.0, 12.0), (76.0, 12.0)):
            mb.box((40.0 * math.cos(a), 40.0 * math.sin(a), z), (4.0, 9.0, h), DARK, rot_deg=(0, 0, math.degrees(a)))
        mb.cylinder((41.9 * math.cos(a), 41.9 * math.sin(a), 46.0), 1.7, 0.6, STEEL, segments=14,
                    rot_deg=(0, 90, math.degrees(a)))
    _tube(mb, 38.0, 41.5, 57.5, 64.5, DARK, bevel=1.0)
    _tube(mb, HOLE, 42.0, rim - 8, rim, SILVER, bevel=1.6)
    _lathe(mb, [(HOLE, rim - 7.9), (HOLE, 20.0), (0, 20.0)], BLACK)  # the inside, seen while it is empty
    mb.box((50.0, 0, BASE_FLOOR + 0.06), (9.0, 2.4, 0.2), "M_Plastic_Yellow")  # straight ahead
    # The panel at the back: one socket for every motor and one for the tool.
    mb.box((-57.0, 0, 18.0), (22.0, 62.0, 20.0), DARK)
    img = label_texture(f"{part_id}_label", 60.0, 6.0, ["JOINT 1      JOINT 2      JOINT 3     TOOL"], tex_dir,
                        bg="#2a2b2e", fg="#f0f1f2", px=512)
    textured(f"M_{part_id}_Label", img, 0.0, 0.5)
    mb.decal((-68.05, 0, 23.6), (60.0, 6.0), f"M_{part_id}_Label", facing="-x")
    contacts, y = [], 27.6
    for n in (4, 4, 4, 2):
        row = [y - 1.2 - (i + 0.5) * PITCH for i in range(n)]
        contacts += _socket(mb, -68.6, row, 15.0)
        y = row[-1] - PITCH / 2 - 1.2 - 3.4
    mb.build(col, root)
    for pid, c in zip(_lines(1), contacts):
        side_pin(col, root, pid, c, "-x")
    signs = dict(zip(COILS, ("A+", "A-", "B+", "B-")))
    pins = [{"id": f"J{j}_{c}", "label": f"J{j} {signs[c]}", "type": "passive"} for j in (1, 2, 3) for c in COILS]
    pins += [{"id": "TOOL_PLUS", "label": "Tool +", "type": "passive"},
             {"id": "TOOL_MINUS", "label": "Tool -", "type": "passive"}]
    return root, dict(
        category="mechanics", name="Robot arm base (closed)", budget="module", fidelity="behavioural", pins=pins,
        symbol=None,
        plug=[{"kind": NEMA_PLUG["kind"], "pins": [f"J{j}_{c}" for c in COILS]} for j in (1, 2, 3)],
        seats=[_seat("arm_joint", y=BASE_FLOOR)],
        description="The foot of a closed robot arm. The first joint stands inside it. The cables of up to three joints "
                    "and of the tool run through the arm and end in the sockets at its back, so no wire hangs outside.",
        limits=["Joint 1 is the lowest one, joint 2 the next, and so on up the arm.",
                "It stands by itself: Skema does not work out whether the arm would tip it over."])


def build_shoulder(part_id="arm_closed_shoulder", tex_dir=None):
    col, root, mb = _begin(part_id)
    front, back = -(LENGTH + SHOULDER_REAR - 14.0), -(SHOULDER_REAR + 6.0)  # along Y, which points away from the front
    mid, half = (front + back) / 2, (back - front) / 2
    _lathe(mb, _round([(0, 0), (42.0, 0), (42.0, 7.0), (0, 7.0)], {2: 2.0}), SILVER)
    low, high = _oval(38.0, 38.0, 37.9), _oval(31.0, half - 2.0, 9.0)
    rings = []
    for k in range(9):  # from the round flange to the collar, whose curve its upper edge follows
        t = k / 8
        s = t * t * (3 - 2 * t)
        ring = []
        for (x0, y0), (x1, y1) in zip(low, high):
            x, y = x0 + (x1 - x0) * s, y0 + (y1 + mid - y0) * s
            end = SHOULDER - math.sqrt((COLLAR - 1.5) ** 2 - min(abs(x1), COLLAR - 2) ** 2)
            ring.append((x, y, 6.0 + (end - 6.0) * t))
        rings.append(ring)
    _skin(mb, rings, SILVER)
    _tube(mb, HOLE, COLLAR, -half, half, SILVER, bevel=2.4, at=(0, mid, SHOULDER), axis="y")
    _tube(mb, COLLAR - 0.6, COLLAR + 0.05, half - 9.0, half - 8.2, DARK, bevel=0.01, at=(0, mid, SHOULDER), axis="y")
    for y in (mid - half + 14, mid + half - 14):  # screws of the clamp
        mb.cylinder((0, y, SHOULDER + COLLAR + 0.1), 2.6, 0.6, STEEL, segments=18)
        mb.cylinder((0, y, SHOULDER + COLLAR + 0.42), 1.4, 0.06, HOLE_MAT, segments=6, smooth=False)
    mb.box((40.0, 0, 7.02), (4.0, 2.0, 0.2), "M_Plastic_Yellow")  # where the arm points
    mb.build(col, root)
    return root, _meta(
        "Robot arm shoulder (closed)",
        "Turns on the first joint of a closed robot arm and holds the second one, which lifts the upper arm.",
        ["It turns up to 170 degrees each way, so that the cables inside do not wind up. A motor that drives on loses "
         "steps."],
        mount=_mount("arm_flange", stops=[-170, 170]), cable=THROUGH,
        seats=[_seat("arm_joint", y=SHOULDER, z=SHOULDER_REAR, rotation=FRONT)])


def _beam(mb, start, end, sizes, z, reach=0.0):
    """A hollow beam along Y from start to end; with `reach` its end follows a collar of that radius."""
    a, b = (_oval(w, t, min(w, t) * 0.72) for w, t in sizes)
    rings = []
    for k in range(7):
        t = k / 6
        ring = []
        for (x0, h0), (x1, h1) in zip(a, b):
            stop = end - math.sqrt(reach ** 2 - x1 ** 2) if reach else end
            ring.append((x0 + (x1 - x0) * t, start + (stop - start) * t, z + h0 + (h1 - h0) * t))
        rings.append(ring[::-1])
    _skin(mb, rings, SILVER)


def build_upper(part_id="arm_closed_upper", tex_dir=None):
    col, root, mb = _begin(part_id)
    mid = UPPER_THICK / 2
    _solid(mb, COLLAR, 0.0, UPPER_THICK, SILVER, 5.0)
    _cap(mb, 27.0, UPPER_THICK, screws=6)
    _beam(mb, 22.0, UPPER, ((29.0, 20.5), (27.0, 20.5)), mid, reach=COLLAR - 1.5)
    _tube(mb, HOLE, COLLAR, 0.0, UPPER_THICK, SILVER, bevel=3.0, at=(0, UPPER, 0))
    mb.build(col, root)
    return root, _meta(
        "Robot arm, upper arm (closed, 140 mm)",
        "From the shoulder to the elbow, 140 mm from joint to joint. It holds the third joint, and the cables run "
        "through it.",
        ["It moves from 45 degrees behind upright to 110 degrees in front of it. A motor that drives on loses steps.",
         "It passes through things in its way: Skema does not check whether the arm bumps into something."],
        mount=_mount("arm_flange", stops=[-45, 110]), cable=THROUGH,
        seats=[_seat("arm_joint", y=ELBOW_REAR, z=-UPPER, rotation=DOWN)])


def build_fore(part_id="arm_closed_fore", tex_dir=None):
    col, root, mb = _begin(part_id)
    _solid(mb, 34.0, 0.0, 2 * FORE_HALF, SILVER, 5.0)
    _cap(mb, 24.0, 2 * FORE_HALF, screws=6)
    beam = MeshBuilder("beam")
    _beam(beam, 20.0, FORE - 8.0, ((26.0, 18.5), (15.0, 12.0)), FORE_HALF)
    for v in beam.bm.verts:  # lies along X
        v.co = Vector((v.co.y, -v.co.x, v.co.z))
    beam.build(col, root)
    _solid(mb, 17.0, FORE_HALF - 13.0, FORE_HALF + 13.0, SILVER, 1.5, at=(FORE, 0, 0))
    mb.build(col, root)
    return root, _meta(
        "Robot arm, forearm (closed, 120 mm)",
        "From the elbow to the wrist, 120 mm. The tool hangs in the wrist and gets its power through the arm.",
        ["On the elbow it moves from almost straight to folded: 85 degrees up and 75 degrees down from square.",
         "It passes through things in its way: Skema does not check whether the arm bumps into something."],
        mount=_mount("arm_flange", stops=[-75, 85]), cable=THROUGH,
        seats=[_seat("arm_wrist", FORE, FORE_HALF, 0, rotation=BACK, hangs=True)])


def build_tool(part_id="arm_tool_magnet", tex_dir=None):
    col, root, mb = _begin(part_id)
    for y0 in (-18.2, 13.6):  # the two cheeks round the wrist
        side = [(15 * math.cos(a), TOOL + 15 * math.sin(a)) for a in (math.pi * k / 20 for k in range(21))]
        outline = [(15, 36.0), *side, (-15, 36.0)]
        ring = lambda y: [(x, y, z) for x, z in outline]
        _skin(mb, [ring(y0 + 4.6), ring(y0)], DARK)
        for y, flip in ((y0, False), (y0 + 4.6, True)):
            f = mb.bm.faces.new([mb.bm.verts.new(Vector(p) * MM) for p in (ring(y)[::-1] if flip else ring(y))])
            f.material_index = mb._slot(DARK)
    for s in (-1, 1):
        mb.cylinder((0, s * 18.3, TOOL), 9.0, 0.4, SILVER, segments=40, rot_deg=(90, 0, 0), smooth=False)
        mb.cylinder((0, s * 18.55, TOOL), 3.0, 0.2, HOLE_MAT, segments=6, rot_deg=(90, 0, 0), smooth=False)
    _lathe(mb, _round([(0, 18.0), (19.4, 18.0), (19.4, 42.0), (0, 42.0)], {1: 3.0, 2: 1.5}), DARK, segments=56)
    _tube(mb, 18.8, 19.5, 33.0, 34.0, SILVER, bevel=0.01)
    _lathe(mb, _round([(0, 6.0), (13.0, 6.0), (13.0, 18.5)], {1: 1.5}), BLACK, segments=48)
    _lathe(mb, _round([(0, 0), (10.0, 0), (10.0, 7.0)], {1: 0.4}), STEEL, segments=40)
    mb.cylinder((0, 0, -0.02), 8.4, 0.05, BLACK, segments=40, smooth=False)
    mb.cylinder((0, 0, -0.05), 4.6, 0.1, STEEL, segments=32, smooth=False)
    contacts = _socket(mb, 19.9, [0.5 * PITCH, -0.5 * PITCH], 26.0, out=1)  # to the back once it hangs in the wrist
    mb.build(col, root)
    emit_material("pull", "#ff8a2a")
    glow = MeshBuilder("light_pull")
    glow.cylinder((0, 0, 5.4), 11.4, 1.0, "M_Emit_pull", segments=40, smooth=False)
    glow.build(col, root, channel="single")
    for pid, c in zip(("positive", "negative"), contacts):
        side_pin(col, root, pid, c, "+x")
    return root, dict(
        category="actuators", name="Robot arm magnet tool", budget="module", fidelity="behavioural",
        pins=[{"id": "positive", "label": "+", "type": "power", "voltage": 5, "direction": "input"},
              {"id": "negative", "label": "-", "type": "gnd", "voltage": 0}],
        mount={**_mount("arm_wrist", (0, TOOL, 0)), "headerPins": ["positive", "negative"],
               "pinMap": {"positive": "TOOL_PLUS", "negative": "TOOL_MINUS"}},
        properties={"rated_voltage": 5, "force_n": 25, "current_a": 0.22},
        description="The hand of a closed robot arm: a 5 V holding magnet of 20 mm in a dark housing. It lifts the steel "
                    "disc while it has power. Switch it with a relay or a transistor.",
        limits=["It hangs loosely in the wrist, so it always looks straight down, and it does not swing.",
                "Of the parts in the scene it lifts only the steel disc."])
