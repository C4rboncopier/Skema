"""Pieces of a robot arm that are screwed onto NEMA 17 motors, and what its magnet lifts.

The gearbox has the length (2.41 in), the ratio and the look of a real NEMA 17 planetary gearhead (Applied
Motion 17VL004) with the usual 8 mm output shaft. The other pieces are 3D-printed shapes of Skema, made round it.

Every number here is in millimetres. The pieces fit because of these planes:
- the output flange of a gearbox lies against the back of a 4 mm plate, its shaft goes through;
- 1 mm in front of that plate, 5 mm from the flange, sits the piece that turns.
"""
import math

from .common import MeshBuilder, make_root, part_collection
from .materials import textured
from .motion import corner_cut, curved_label, flat_circle
from .texture2d import label_texture

GEAR_LENGTH = 61.2
PLATE = 4.0
#: The turning piece in front of the flange of its gearbox.
HUB_GAP = PLATE + 1.0
UPPER, FORE = 140.0, 120.0
#: Middle of the hinge at the end of the forearm, over the forearm's underside.
HINGE = 18.0
#: Magnet holder: the back of the magnet and the hinge, over the face of the magnet.
MAGNET_BACK, HOLDER_HINGE = 15.0, 30.0
#: The back of the shoulder plate is this far behind the middle, so that the magnet hangs in the middle.
SHOULDER_BACK = 2 * HUB_GAP + HINGE
SHOULDER_Z = 41.0
#: Underside of the top plate of the base: room for the gearbox and the longest motor.
BASE_TOP = 112.0

R2 = math.sqrt(0.5)
#: glTF turns: +Y to the front (+Z), the same back again, and upside down.
FRONT, BACK, DOWN = [R2, 0, 0, R2], [-R2, 0, 0, R2], [1, 0, 0, 0]

SHELL, DARK, STEEL = "M_Plastic_White", "M_Plastic_Black", "M_Metal_Steel"


def _seat(header, x=0.0, y=0.0, z=0.0, **more):
    """A seat at x, y, z of the glTF model (Y up)."""
    return {"header": header, "origin": [round(v / 1000, 6) for v in (x, y, z)], **more}


def _mount(header, at=None, stops=None):
    spec = {"header": header, "headerPins": []}
    if at:
        spec["at"] = [round(v / 1000, 6) for v in at]
    if stops:
        spec["stops"] = stops
    return spec


def _meta(name, description, limits, **more):
    return dict(category="mechanics", name=name, budget="module", fidelity="behavioural", pins=[], symbol=None,
                description=description, limits=limits, **more)


def _start(part_id):
    col = part_collection(part_id)
    return col, make_root(part_id, col, skema_class="mechanics"), MeshBuilder("body")


def _ring(cx, cy, r, n=32):
    return [(cx + r * math.cos(2 * math.pi * i / n), cy + r * math.sin(2 * math.pi * i / n)) for i in range(n)]


def _screw(mb, x, y, z, r=2.75):
    """Head of an M3 screw, seen from above."""
    mb.cylinder((x, y, z + 0.9), r, 1.8, STEEL, segments=18)
    mb.cylinder((x, y, z + 1.82), r * 0.5, 0.05, "M_Hole", segments=6, smooth=False)


def _boss(mb, z, r, height):
    """The collar that is clamped on the 8 mm shaft, with its screw."""
    mb.cylinder((0, 0, z + height / 2), r, height, DARK, segments=36)
    mb.cylinder((0, 0, z + height + 0.02), 4.3, 0.05, "M_Hole", segments=24, smooth=False)
    mb.cylinder((0, -r, z + height / 2), 2.2, 2.0, STEEL, segments=16, rot_deg=(90, 0, 0))


def _bar(mb, a, b, width, z, height):
    """A beam from a to b, a little thinner than the plate it ends in."""
    (ax, ay), (bx, by) = a, b
    turn = math.degrees(math.atan2(by - ay, bx - ax))
    mb.box(((ax + bx) / 2, (ay + by) / 2, z + height / 2), (math.hypot(bx - ax, by - ay), width, height - 0.4), SHELL,
           rot_deg=(0, 0, turn))


def build_gearbox(part_id="gearbox_nema17_4to1", tex_dir=None):
    col, root, mb = _start(part_id)
    s, n = 42.3, GEAR_LENGTH
    mb.prism(corner_cut(s, 4.0), 0.0, 15.0, STEEL)
    mb.cylinder((0, 0, 33.0), 20.4, 36.4, DARK, segments=48)
    mb.prism(corner_cut(s, 4.0), n - 10.0, 10.0, STEEL)
    for sx in (-15.5, 15.5):
        for sy in (-15.5, 15.5):
            mb.cylinder((sx, sy, n + 0.02), 1.7, 0.05, "M_Hole", segments=16, smooth=False)
    mb.cylinder((0, 0, n + 0.3), 11.0, 0.6, STEEL, segments=40)
    mb.cylinder((0, 0, n + 0.62), 7.5, 0.05, DARK, segments=32, smooth=False)
    mb.cylinder((s / 2, 0, 7.5), 2.4, 0.6, "M_Hole", segments=16, rot_deg=(0, 90, 0))  # to the clamp screw
    img = label_texture(f"{part_id}_label", 24.0, 12.0, ["PLANETARY GEAR", "NEMA 17   4 : 1"], tex_dir,
                        bg="#d9dbdc", fg="#202226", px=256)
    textured(f"M_{part_id}_Label", img, 0.1, 0.45)
    curved_label(mb, 20.4, 33.0, 24.0, 12.0, f"M_{part_id}_Label")
    mb.build(col, root)
    shaft = MeshBuilder("anim_output")
    shaft.cylinder((0, 0, n + 2.6), 4.0, 4.0, STEEL, segments=32)
    shaft.prism(flat_circle(4.0, 3.4, n=32), n + 4.6, 15.4, STEEL)
    shaft.build(col, root, origin_mm=(0, 0, n), skema_anim="rotate", axis="z")
    return root, _meta(
        "Planetary gearbox 4:1 for NEMA 17",
        "Turns four times slower than its NEMA 17 motor and with almost four times the force. Screw a motor onto "
        "one side and a piece of a robot arm onto the other: every joint of the arm is one of these.",
        ["The ratio is exactly 4 to 1. A real one has a little play, about 0.2 degrees.",
         "It holds any weight: an arm in Skema does not sag, and it does not drop when the motors have no power."],
        gear=4, mount=_mount("gear_face", (0, n, 0)),
        seats=[_seat("nema17"), _seat("hub", y=n + HUB_GAP, turns=True)])


def build_base(part_id="arm_base", tex_dir=None):
    col, root, mb = _start(part_id)
    mb.prism(corner_cut(150.0, 14.0), 0.0, 6.0, SHELL)
    for sx in (-1, 1):
        for sy in (-1, 1):
            mb.prism([(sx * 34 + x, sy * 34 + y) for x, y in corner_cut(11.0, 2.0)], 6.0, BASE_TOP - 6.0, SHELL)
            mb.prism([(34, 6), (62, 6), (34, 60)] if sy > 0 else [(-62, 6), (-34, 6), (-34, 60)],
                     sx * 34 - 2.0, 4.0, SHELL, x_axis=True)
            _screw(mb, sx * 62, sy * 62, 6.0, 4.2)
    mb.prism(corner_cut(84.0, 10.0), BASE_TOP, PLATE, SHELL)
    mb.box((70.0, 0, 6.05), (8.0, 2.0, 0.3), "M_Plastic_Yellow")  # straight ahead
    mb.build(col, root)
    return root, _meta(
        "Robot arm base (open)",
        "The stand of a robot arm. A gearbox with its motor hangs under the top plate, and the turntable goes on "
        "its shaft. It also holds a barrier, a turning sign or anything else that turns on a motor.",
        ["It stands by itself: Skema does not work out whether the arm would tip it over."],
        seats=[_seat("gear_face", y=BASE_TOP)])


def build_turntable(part_id="arm_turntable", tex_dir=None):
    col, root, mb = _start(part_id)
    mb.cylinder((0, 0, 3.0), 50.0, 6.0, SHELL, segments=72)
    _boss(mb, 6.0, 11.0, 10.0)
    mid = SHOULDER_BACK - PLATE / 2
    mb.box_z0(0, mid, 5.9, 49.8, PLATE - 0.4, SHOULDER_Z - 5.9, SHELL)
    mb.cylinder((0, mid, SHOULDER_Z), 25.0, PLATE, SHELL, segments=56, rot_deg=(90, 0, 0))
    for sx in (-1, 1):
        mb.prism([(SHOULDER_BACK, 6), (SHOULDER_BACK + 15, 6), (SHOULDER_BACK, 42)], sx * 23.4 - 1.5, 3.0, SHELL,
                 x_axis=True)
        for sz in (-15.5, 15.5):
            mb.cylinder((sx * 15.5, SHOULDER_BACK - PLATE - 0.4, SHOULDER_Z + sz), 2.75, 0.8, STEEL, segments=18,
                        rot_deg=(90, 0, 0))
    mb.box((44.0, 0, 6.05), (8.0, 2.0, 0.3), "M_Plastic_Yellow")  # where the arm points
    mb.build(col, root)
    return root, _meta(
        "Robot arm turntable (open)",
        "The part of a robot arm that turns on the base. Its upright plate holds the gearbox and the motor of the "
        "shoulder.",
        ["It turns up to 170 degrees each way, so that the wires do not wind up. A motor that drives on loses steps."],
        mount=_mount("hub", stops=[-170, 170]),
        seats=[_seat("gear_face", y=SHOULDER_Z, z=-SHOULDER_BACK, rotation=FRONT)])


def build_upper(part_id="arm_upper_140", tex_dir=None):
    col, root, mb = _start(part_id)
    mb.prism(_ring(0, 0, 18.0, 40), 0.0, PLATE, SHELL)
    mb.prism([(x, y + UPPER) for x, y in corner_cut(46.0, 5.0)], 0.0, PLATE, SHELL)
    for s in (-1, 1):
        _bar(mb, (s * 12.5, 8.0), (s * 18.0, UPPER - 20.0), 8.0, 0.0, PLATE)
    for y in (48.0, 84.0):
        mb.box((0, y, PLATE / 2), (30.0, 7.0, PLATE - 0.8), SHELL)
    _boss(mb, PLATE, 11.0, 10.0)
    for sx in (-15.5, 15.5):  # flat heads: the forearm passes 1 mm over them
        for sy in (-15.5, 15.5):
            mb.cylinder((sx, UPPER + sy, PLATE + 0.2), 2.75, 0.5, STEEL, segments=18)
    mb.build(col, root)
    return root, _meta(
        "Robot arm, upper arm (open, 140 mm)",
        "From the shoulder to the elbow, 140 mm from shaft to shaft. The gearbox and the motor of the elbow go on "
        "its end.",
        ["It moves from 45 degrees behind upright to 110 degrees in front of it. A motor that drives on loses steps.",
         "It passes through things in its way: Skema does not check whether the arm bumps into something."],
        mount=_mount("hub", stops=[-45, 110]), seats=[_seat("gear_face", z=-UPPER)])


def build_fore(part_id="arm_fore_120", tex_dir=None):
    col, root, mb = _start(part_id)
    mb.prism(_ring(0, 0, 16.0, 40), 0.0, PLATE, SHELL)
    mb.prism(_ring(FORE, 0, 9.0), 0.0, PLATE, SHELL)
    for s in (-1, 1):
        _bar(mb, (6.0, s * 11.0), (FORE - 2.0, s * 5.6), 6.5, 0.0, PLATE)
    for x, w in ((42.0, 14.0), (78.0, 10.0)):
        mb.box((x, 0, PLATE / 2), (6.0, w, PLATE - 0.8), SHELL)
    _boss(mb, PLATE, 10.0, 10.0)
    mb.cylinder((FORE, 0, (PLATE + HINGE - 4.6) / 2), 4.0, HINGE - 4.6 - PLATE, DARK, segments=24)
    mb.cylinder((FORE, 0, HINGE), 2.0, 15.0, STEEL, segments=20)
    mb.cylinder((FORE, 0, HINGE + 6.0), 3.6, 2.4, STEEL, segments=6, smooth=False)
    mb.build(col, root)
    return root, _meta(
        "Robot arm, forearm (open, 120 mm)",
        "From the elbow to the hand, 120 mm. The magnet holder hangs on the pin at its end. On a base and a gearbox "
        "it is also the arm of a barrier.",
        ["On the elbow it moves from almost straight to folded: 85 degrees up and 75 degrees down from square.",
         "It passes through things in its way: Skema does not check whether the arm bumps into something."],
        mount=_mount("hub", stops=[-85, 75]),
        seats=[_seat("tool", FORE, HINGE, 0, rotation=BACK, hangs=True)])


def build_holder(part_id="arm_magnet_holder", tex_dir=None):
    col, root, mb = _start(part_id)
    mb.cylinder((0, 0, MAGNET_BACK + 1.5), 13.2, 3.0, SHELL, segments=48)
    for s in (-1, 1):
        mb.box_z0(0, s * 11.8, 3.0, 15.0, 2.8, MAGNET_BACK - 2.9, SHELL)
    mb.box_z0(0, 0, MAGNET_BACK + 2.9, 10.0, 7.4, HOLDER_HINGE - MAGNET_BACK - 2.9, SHELL)
    mb.cylinder((0, 0, HOLDER_HINGE), 6.0, 8.0, SHELL, segments=32, rot_deg=(90, 0, 0))
    for s in (-1, 1):
        mb.cylinder((0, s * 4.02, HOLDER_HINGE), 2.2, 0.05, "M_Hole", segments=20, rot_deg=(90, 0, 0), smooth=False)
    mb.build(col, root)
    return root, _meta(
        "Robot arm magnet holder (open)",
        "Holds the 20 mm electromagnet at the end of the forearm. It hangs loosely on its pin, so the magnet always "
        "looks straight down.",
        ["It does not swing: it hangs straight down at every moment."],
        mount=_mount("tool", (0, HOLDER_HINGE, 0)),
        seats=[_seat("magnet", y=MAGNET_BACK, rotation=DOWN)])


def build_disc(part_id="steel_disc", tex_dir=None):
    col, root, mb = _start(part_id)
    mb.cylinder((0, 0, 0.3), 19.4, 0.6, STEEL, segments=56, radius2=20.0)
    mb.cylinder((0, 0, 2.5), 20.0, 3.8, STEEL, segments=56)
    mb.cylinder((0, 0, 4.7), 20.0, 0.6, STEEL, segments=56, radius2=19.4)
    mb.build(col, root)
    return root, _meta(
        "Steel disc (40 mm)",
        "A flat piece of steel, 40 mm wide and 5 mm high, about 49 g. An electromagnet that is on lifts it; when the "
        "magnet lets go, it falls onto the table, a box or another disc.",
        ["Only a magnet that looks down picks it up, from 3 mm away or closer.",
         "It falls straight down and lies flat. It does not roll, and it falls through the parts of a circuit."])
