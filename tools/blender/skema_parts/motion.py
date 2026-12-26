"""Motors, stepper drivers and relays added in 0.5.0.

Sizes follow the drawings of the usual parts: 28BYJ-48 (ears 35 mm apart, shaft 8 mm off centre), NEMA 17
(42.3 mm square, 31 mm holes, 22 mm boss, 5 mm shaft), the 0.8" x 0.6" driver carriers, the 96 x 56 x 33 mm
TB6600 box and the 5 V relay boards with 2, 4 and 8 channels.
"""
import math

from mathutils import Vector

from .actuators import _cable, _female_housing
from .breakout import press, spot, tint
from .common import MM, PITCH, MeshBuilder, make_pin, make_root, part_collection
from .materials import emit_material, textured
from .module import (LEG_BELOW, T, Silk, chip, header_down, header_up, header_xs, passives, pcb, pin_meta, pins,
                     screw_terminal, side_pin, smd_led, wire_leads)
from .shields import _base, _finish_pass_through, _info, _meta, _mount_spec, HEADER_PIN_IDS, header_pin_meta
from .texture2d import label_texture

PASSIVE = "passive"


# --------------------------------------------------------------------------- small shapes

def flat_circle(r, cut_hi=None, cut_lo=None, n=24):
    """Outline of a round shaft with one or two flats (at y = cut_hi and y = -cut_lo)."""
    pts = []
    for i in range(n):
        a = 2 * math.pi * i / n
        x, y = r * math.cos(a), r * math.sin(a)
        if cut_hi is not None:
            y = min(y, cut_hi)
        if cut_lo is not None:
            y = max(y, -cut_lo)
        if not pts or math.hypot(x - pts[-1][0], y - pts[-1][1]) > 0.02:
            pts.append((x, y))
    out = []
    for i, p in enumerate(pts):  # drop the points in the middle of a flat
        a, b = pts[i - 1], pts[(i + 1) % len(pts)]
        if abs((p[0] - a[0]) * (b[1] - a[1]) - (p[1] - a[1]) * (b[0] - a[0])) > 1e-6:
            out.append(p)
    return out


def corner_cut(s, c):
    """A square of side s with its corners cut by c."""
    h = s / 2
    return [(h, -h + c), (h, h - c), (h - c, h), (-h + c, h), (-h, h - c), (-h, -h + c), (-h + c, -h), (h - c, -h)]


def flag(mb, x, y, z, r):
    """A piece of tape on the shaft, so that a turn can be seen."""
    mb.box((x + r + 3.6, y, z), (7.4, 0.3, 3.0), "M_Plastic_Yellow")


def curved_label(mb, r, z, w, h, mat, steps=8):
    """A label of w x h mm stuck round a can of radius r, in the middle of its front (-Y)."""
    span = w / r
    for i in range(steps):
        a0, a1 = (-math.pi / 2 + span * (k / steps - 0.5) for k in (i, i + 1))
        mid = (a0 + a1) / 2
        rr = (r + 0.06) * math.cos((a1 - a0) / 2)
        faces = mb.decal((0, 0, 0), (2 * (r + 0.06) * math.sin((a1 - a0) / 2), h), mat, facing="-y",
                         uv_rect=(i / steps, 0, (i + 1) / steps, 1))
        turn = mid + math.pi / 2
        for f in faces:
            for v in f.verts:
                x, zz = v.co.x / MM, v.co.z / MM
                v.co = Vector((x * math.cos(turn) + rr * math.sin(turn), x * math.sin(turn) - rr * math.cos(turn), zz + z)) * MM


def white_plug(mb, x_open, y, z, n):
    """White XH plug at the end of a cable, openings facing -X."""
    mb.box((x_open + 4.5, y, z), (9.0, n * 2.54 + 1.6, 5.4), "M_Plastic_White")
    out = []
    for i in range(n):
        yy = y + (i - (n - 1) / 2) * 2.54
        mb.box((x_open - 0.01, yy, z), (0.05, 1.2, 1.2), "M_Hole")
        out.append((x_open, yy, z))
    return out


def white_socket(mb, x, y, z, n, height=7.0):
    """Open white 5-way socket on a board (row along Y); the pins inside are the contacts."""
    ln, wd = n * PITCH + 2.2, 5.8
    mb.box_z0(x, y, z, wd, ln, 1.2, "M_Plastic_White")
    for s in (-1, 1):
        mb.box_z0(x, y + s * (ln / 2 - 0.4), z, wd, 0.8, height, "M_Plastic_White")
    mb.box_z0(x + wd / 2 - 0.4, y, z, 0.8, ln, height, "M_Plastic_White")
    mb.box_z0(x - wd / 2 + 0.4, y, z, 0.8, ln, height - 1.6, "M_Plastic_White")
    out = []
    for i in range(n):
        yy = y + ((n - 1) / 2 - i) * PITCH
        mb.box_z0(x, yy, z, 0.64, 0.64, height - 0.6, "M_Metal_Tin")
        out.append((x, yy, z + height - 0.6))
    return out


def round_led(col, root, name, x, y, z, lit="#ff3020", r=1.5):
    m = MeshBuilder(f"light_{name}")
    tint(emit_material(name, lit), "#d8dadc")
    m.cylinder((x, y, z + 2.0), r, 4.0, f"M_Emit_{name}", segments=18, caps=False)
    m.hemisphere((x, y, z + 4.0), r, f"M_Emit_{name}", u=18, v=5)
    m.build(col, root, channel="single")


def jumper(mb, x, y, z, along="x", length=2):
    ln = length * PITCH
    mb.box_z0(x, y, z + 2.6, ln if along == "x" else 2.4, 2.4 if along == "x" else ln, 6.0, "M_Plastic_Black")


def header_up_y(mb, x, ys, z_top, length=6.0):
    """header_up with the row along Y."""
    for y in ys:
        mb.box_z0(x, y, z_top, PITCH, PITCH, 2.5, "M_Plastic_Black")
        mb.box_z0(x, y, z_top - T - 1.0, 0.64, 0.64, length + 2.5 + T + 1.0, "M_Metal_Gold")
    return [(x, y, z_top + 2.5 + length) for y in ys]


# --------------------------------------------------------------------------- 28BYJ steppers

COIL_WIRES = ("M_Wire_Blue", "M_Wire_Pink", "M_Wire_Yellow", "M_Wire_Orange", "M_Wire_Red")
COIL_LABELS = ("A (blue)", "B (pink)", "C (yellow)", "D (orange)", "+ (red)")
STEPPER_PLUG = {"kind": "stepper_5pin", "pins": ["A", "B", "C", "D", "COM"]}


def _byj_shaft(mb, style, x, z):
    """The output shaft from the top of the collar at z."""
    metal = "M_Metal_Brass" if style == "standard" else "M_Metal_Steel"
    if style == "standard":  # 5 mm with two flats 3 mm apart over the last 6 mm
        mb.cylinder((x, 0, z + 1.0), 2.5, 2.0, metal, segments=24)
        mb.prism(flat_circle(2.5, 1.5, 1.5), z + 2.0, 6.0, metal, at=(x, 0))
        return z + 8.0
    if style == "A":  # long shaft with two flats over its whole free length
        mb.cylinder((x, 0, z + 0.6), 2.5, 1.2, metal, segments=24)
        mb.prism(flat_circle(2.5, 1.5, 1.5), z + 1.2, 8.8, metal, at=(x, 0))
        return z + 10.0
    if style == "B":  # flat shaft with a hole through its flats
        mb.cylinder((x, 0, z + 0.6), 3.0, 1.2, metal, segments=24)
        mb.prism(flat_circle(3.0, 1.9, 1.9), z + 1.2, 8.3, metal, at=(x, 0))
        for s in (-1, 1):
            mb.cylinder((x, s * 1.91, z + 6.2), 1.15, 0.05, "M_Hole", segments=16, rot_deg=(90, 0, 0), smooth=False)
        return z + 9.5
    if style == "C":  # round hollow shaft with a slot across its end
        mb.cylinder((x, 0, z + 3.4), 2.5, 6.8, metal, segments=24)
        for s in (-1, 1):
            half = [(p[0], p[1]) for p in flat_circle(2.5, None, -0.6)]
            pts = half if s == 1 else [(-a, -b) for a, b in half]
            mb.prism(pts, z + 6.8, 2.7, metal, at=(x, 0))
        mb.box((x, 0, z + 6.83), (4.8, 1.18, 0.05), "M_Hole")
        mb.cylinder((x, 0, z + 9.52), 0.95, 0.05, "M_Hole", segments=14, smooth=False)
        return z + 9.5
    mb.cylinder((x, 0, z + 0.6), 3.0, 1.2, metal, segments=24)  # D: short and wide with two flats
    mb.prism(flat_circle(3.0, 1.9, 1.9), z + 1.2, 4.8, metal, at=(x, 0))
    return z + 6.0


def build_byj(part_id, style="standard", volts=5, tex_dir=None):
    """28BYJ stepper: 28 mm can, 19 mm high. The connector box is at -X, the shaft 8 mm towards +X, the
    two ears stand along Y with their holes 35 mm apart. The cable ends in a white 5-way plug."""
    col = part_collection(part_id)
    root = make_root(part_id, col, skema_class="actuator")
    top, x_shaft = 19.0, 8.0
    mb = MeshBuilder("body")
    mb.cylinder((0, 0, top / 2), 14.0, top, "M_Metal_Steel", segments=44)
    mb.cylinder((0, 0, top + 0.15), 13.3, 0.3, "M_Metal_Tin", segments=44)
    mb.box_z0(0, 0, top - 0.8, 7.0, 35.0, 0.8, "M_Metal_Steel")
    for s in (-1, 1):
        mb.cylinder((0, s * 17.5, top - 0.4), 3.5, 0.79, "M_Metal_Steel", segments=20)
        mb.cylinder((0, s * 17.5, top + 0.02), 2.1, 0.05, "M_Hole", segments=20, smooth=False)
    for a in range(20, 380, 45):  # the folded tabs that hold the lid
        r = math.radians(a)
        mb.box((13.0 * math.cos(r), 13.0 * math.sin(r), top + 0.32), (1.0, 3.0, 0.25), "M_Plastic_Grey", rot_deg=(0, 0, a))
    for px, py in ((-2.0, 4.5), (-5.0, -1.5), (0.0, -3.5)):
        mb.cylinder((px, py, top + 0.35), 0.8, 0.2, "M_Metal_Steel", segments=12)
    box = "M_Plastic_Blue" if style == "standard" else "M_Plastic_White"
    mb.box_z0(-14.5, 0, 1.0, 5.4, 14.6, 17.0, box)
    mb.box_z0(-16.0, 0, 1.0, 3.0, 12.0, 6.0, box)
    mb.cylinder((x_shaft, 0, top + 0.9), 4.5, 1.5, "M_Metal_Steel", segments=28)
    img = label_texture(f"{part_id}_label", 20.0, 10.0, ["STEP MOTOR", "28BYJ-48", f"{volts}V DC"], tex_dir,
                        bg="#dfe1e2", fg="#2c8a5a", px=256)
    textured(f"M_{part_id}_Label", img, 0.0, 0.45)
    curved_label(mb, 14.1, 9.6, 17.0, 8.5, f"M_{part_id}_Label")
    _cable(mb, -17.0, 0, 3.6, -80.0, list(COIL_WIRES), pitch=1.5, width=1.1)
    contacts = white_plug(mb, -89.0, 0, 3.6, 5)
    mb.build(col, root)
    z = top + 1.65
    shaft = MeshBuilder("anim_stepper")
    z_end = _byj_shaft(shaft, style, x_shaft, z)
    flag(shaft, x_shaft, 0, z_end - 2.2, 2.3)
    shaft.build(col, root, origin_mm=(x_shaft, 0, z), skema_anim="rotate", axis="z")
    ids = STEPPER_PLUG["pins"]
    for pid, c in zip(ids, contacts):
        side_pin(col, root, pid, c, "-x")
    words = {"standard": "with two flats on its shaft", "A": "type A, long shaft with two flats",
             "B": "type B, flat shaft with a cross hole", "C": "type C, hollow shaft with a slot",
             "D": "type D, short flat shaft"}[style]
    name = "Stepper motor 28BYJ-48 (5 V)" if style == "standard" else f"Stepper motor 28BYJ type {style}"
    return root, dict(category="actuators", name=name, budget="module", fidelity="behavioural",
                      pins=[{"id": i, "label": lb, "type": PASSIVE} for i, lb in zip(ids, COIL_LABELS)],
                      plug=STEPPER_PLUG,
                      description=f"A small geared stepper, {words}. 2048 full steps make one turn. Use it with a ULN2003 driver board.",
                      limits=["It loses steps only when the coils change too fast (over about 1000 steps a second), not under a load.",
                              "The gear ratio is 1 to 64 exactly. The yellow flag on the shaft is there to see it turn."],
                      properties={"steps_per_turn": 2048, "rated_voltage": volts})


# --------------------------------------------------------------------------- NEMA 17

NEMA_WIRES = ("M_Wire_Black", "M_Wire_Green", "M_Wire_Red", "M_Wire_Blue")
NEMA_PLUG = {"kind": "stepper_4pin", "pins": ["A1", "A2", "B1", "B2"]}


def build_nema17(part_id="stepper_nema17", length=40.0, amps=1.7, ncm=40, tex_dir=None):
    """NEMA 17: 42.3 mm square, four M3 holes 31 mm apart, 22 x 2 mm boss, 5 mm shaft with one flat."""
    col = part_collection(part_id)
    root = make_root(part_id, col, skema_class="actuator")
    s, end = 42.3, 9.0
    mb = MeshBuilder("body")
    mb.prism(corner_cut(s, 4.0), 0.0, end, "M_Metal_Steel")
    mb.prism(corner_cut(s, 6.5), end, length - 2 * end, "M_Plastic_Black")
    mb.prism(corner_cut(s, 4.0), length - end, end, "M_Metal_Steel")
    n = max(2, int((length - 2 * end) // 3.4))
    for i in range(1, n):  # the stacked sheets of the stator
        z = end + (length - 2 * end) * i / n
        for a, b in (((s + 0.05, s - 13.6), 0), ((s - 13.6, s + 0.05), 0)):
            mb.box((0, 0, z), (*a, 0.25), "M_Aluminium")
    for sx in (-1, 1):
        for sy in (-1, 1):
            mb.cylinder((sx * 15.5, sy * 15.5, length + 0.02), 1.7, 0.05, "M_Hole", segments=16, smooth=False)
    mb.cylinder((0, 0, length + 1.0), 11.0, 2.0, "M_Metal_Steel", segments=40)
    mb.cylinder((0, 0, length + 2.02), 4.4, 0.05, "M_Plastic_Grey", segments=28, smooth=False)
    img = label_texture(f"{part_id}_label", 26.0, 10.0, ["STEPPER MOTOR", f"NEMA 17   {amps:g} A", "1.8 deg / STEP"], tex_dir,
                        bg="#e9eaea", fg="#202226", px=256)
    textured(f"M_{part_id}_Label", img, 0.0, 0.45)
    mb.decal((0, -s / 2 - 0.1, length / 2), (24.0, min(10.0, length - 2 * end - 2)), f"M_{part_id}_Label", facing="-y")
    mb.box_z0(-s / 2 - 1.8, 0, 1.0, 5.6, 16.4, 6.6, "M_Plastic_White")
    _cable(mb, -s / 2 - 4.6, 0, 4.2, -s / 2 - 75.0, list(NEMA_WIRES), pitch=1.9, width=1.5)
    contacts = _female_housing(mb, -s / 2 - 89.0, 0, 4.2, 4)
    mb.build(col, root)
    z = length + 2.05
    shaft = MeshBuilder("anim_stepper")
    shaft.cylinder((0, 0, z + 2.0), 2.5, 4.0, "M_Metal_Tin", segments=24)
    shaft.prism(flat_circle(2.5, 2.0), z + 4.0, 18.0, "M_Metal_Tin")
    flag(shaft, 0, 0, z + 18.0, 2.5)
    shaft.build(col, root, origin_mm=(0, 0, z), skema_anim="rotate", axis="z")
    ids = NEMA_PLUG["pins"]
    for pid, c in zip(ids, contacts):
        side_pin(col, root, pid, c, "-x")
    labels = ["A+ (black)", "A- (green)", "B+ (red)", "B- (blue)"]
    size = {34.0: " short", 40.0: "", 48.0: " long"}[length]
    return root, dict(category="actuators", name=f"Stepper motor NEMA 17{size} ({length:g} mm)", budget="module",
                      fidelity="behavioural", plug=NEMA_PLUG,
                      mount={"header": "nema17", "headerPins": [], "at": [0, length / 1000, 0]},
                      pins=[{"id": i, "label": lb, "type": PASSIVE} for i, lb in zip(ids, labels)],
                      description=f"The stepper of 3D printers and robot arms: 200 full steps make one turn, finer with microsteps. About {ncm} N·cm. It needs a stepper driver such as the A4988.",
                      limits=["It loses steps above about 10 turns a second, not under a load.",
                              "The yellow flag on the shaft is there to see it turn."],
                      properties={"steps_per_turn": 200, "coil_a": amps, "holding_ncm": ncm})


# --------------------------------------------------------------------------- ULN2003 boards

ULN_SOCKET = [{"kind": "stepper_5pin", "pins": ["OUTA", "OUTB", "OUTC", "OUTD", "COM"], "label": "the motor socket"}]
ULN_OUT = [{"id": i, "label": lb, "type": PASSIVE}
           for i, lb in zip(("OUTA", "OUTB", "OUTC", "OUTD", "COM"), ("A", "B", "C", "D", "+"))]


def build_uln2003_green(part_id="driver_uln2003", tex_dir=None):
    """The green 35 x 32 mm board: IN1 to IN4 at -X with the empty holes of IN5 to IN7, the DIP chip, the
    white motor socket and four round LEDs at +X, resistors, capacitor and power pins at -Y."""
    col = part_collection(part_id)
    root = make_root(part_id, col, skema_class="actuator")
    w, d = 35.0, 32.0
    silk = Silk(w, d, "M_PCB_Green")
    for sx in (-1, 1):
        for sy in (-1, 1):
            silk.hole(sx * 14.8, sy * 13.3, 1.5)
    hx, ys = -12.4, [2.0 + (3 - i) * PITCH for i in range(7)]
    for i, y in enumerate(ys):
        silk.pad(hx, y)
        silk.text(hx - 2.0, y, f"IN{i + 1}", 0.95, align="RIGHT")
        if i > 3:
            silk.lay.disc(hx, y, 0.45, "#101010")
    silk.box(-5.2, 2.0, 9.6, 20.6)
    py, pxs = -12.4, [-7.6 + i * PITCH for i in range(4)]
    silk.text(pxs[0], py - 2.1, "-", 1.4)
    silk.text(pxs[1], py - 2.1, "+", 1.4)
    silk.text(pxs[0] - 2.0, py + 2.4, "5-12V", 1.0)
    for i, y in enumerate((9.4, 4.8, 0.2, -4.4)):
        silk.text(14.9, y, "ABCD"[i], 1.1)
    top = pcb(col, root, part_id, w, d, silk, tex_dir, z0=2.0)
    mb = MeshBuilder("components")
    for sx in (-1, 1):
        for sy in (-1, 1):
            mb.cylinder((sx * 14.8, sy * 13.3, 1.0), 1.6, 2.0, "M_Metal_Tin", segments=8)  # stands level
    ins = header_up_y(mb, hx, ys[:4], top)
    mb.box_z0(-5.2, 2.0, top, 7.8, 20.2, 2.6, "M_Plastic_Black")  # chip socket
    mb.box_z0(-5.2, 2.0, top + 2.6, 6.4, 19.3, 3.3, "M_Chip")
    mb.cylinder((-5.2, 11.0, top + 5.92), 0.9, 0.05, "M_Hole", segments=12, smooth=False)
    for i in range(8):
        for s in (-1, 1):
            mb.box_z0(-5.2 + s * 3.6, 2.0 + (i - 3.5) * PITCH, top + 2.4, 0.9, 0.9, 2.4, "M_Metal_Tin")
    outs = white_socket(mb, 4.6, 2.4, top, 5)
    for i, n in enumerate("abcd"):
        round_led(col, root, f"led_{n}", 10.8, (9.4, 4.8, 0.2, -4.4)[i], top)
    for x in (4.6, 7.0, 9.4, 11.8):  # resistors standing along Y
        mb.cylinder((x, -10.4, top + 1.0), 0.8, 4.2, "M_Ceramic_Tan", segments=10, rot_deg=(90, 0, 0))
        for o, c in ((-1.0, "M_Plastic_Red"), (0.0, "M_Wire_Black"), (1.0, "M_Wire_Orange")):
            mb.cylinder((x, -10.4 + o, top + 1.0), 0.84, 0.4, c, segments=10, rot_deg=(90, 0, 0))
        mb.cylinder((x, -10.4, top + 1.0), 0.25, 6.6, "M_Metal_Tin", segments=6, rot_deg=(90, 0, 0))
    mb.cylinder((1.8, -10.2, top + 3.2), 2.2, 1.8, "M_Plastic_Yellow", segments=20, rot_deg=(0, 90, 0))
    power = header_up(mb, pxs, py, top)
    jumper(mb, (pxs[2] + pxs[3]) / 2, py, top)
    mb.build(col, root)
    ids = ["IN1", "IN2", "IN3", "IN4", "GND", "VCC"]
    for pid, c in zip(ids + [p["id"] for p in ULN_OUT], ins + power[:2] + outs):
        make_pin(pid, root, col, c, direction="up")
    meta = pin_meta([(f"IN{i}", "digital", 5) for i in range(1, 5)]
                    + [("GND", "gnd", 0, "-"), ("VCC", "power", 5, "+ (5-12V)")]) + [dict(p) for p in ULN_OUT]
    return root, dict(category="drivers", name="Stepper driver ULN2003 (green)", budget="module", fidelity="behavioural",
                      pins=meta, sockets=ULN_SOCKET, properties={}, connectivity={"kind": "groups", "groups": [["VCC", "COM"]]},
                      description="Drives the coils of a 28BYJ-48 stepper: HIGH on IN1 to IN4 pulls the output A to D to ground and lights its LED.",
                      limits=["The jumper next to the power pins stays on."])


def build_uln2003_blue(part_id="driver_uln2003_mini", tex_dir=None):
    """The blue 40.5 x 20.5 mm board: IN1 to IN7 at -X, the seven outputs at +X, chip and LEDs in SMD."""
    col = part_collection(part_id)
    root = make_root(part_id, col, skema_class="actuator")
    w, d = 40.5, 20.5
    silk = Silk(w, d, "M_PCB_Blue")
    ys = [(3 - i) * PITCH for i in range(7)]
    xi, xo = -w / 2 + 1.8, w / 2 - 1.8
    for i, y in enumerate(ys):
        silk.pad(xi, y)
        silk.pad(xo, y)
        silk.text(xi + 1.8, y, f"IN{i + 1}", 0.85, align="LEFT")
        silk.text(xo - 1.8, y, "ABCDEFG"[i], 0.95)
    pxs, py = [-9.4 + i * PITCH for i in range(4)], -8.4
    silk.text(pxs[0], py + 2.2, "GND", 0.8)
    silk.text(pxs[1] + 0.3, py + 2.2, "VCC", 0.8)
    for i in range(4):
        y = 6.6 - i * 3.6
        silk.text(5.4, y + 1.5, f"R{i + 1}", 0.8)
        silk.text(1.0, y + 1.5, f"D{i + 1}", 0.8)
        silk.box(5.4, y, 3.0, 1.6)
        silk.box(1.0, y, 3.0, 1.6)
    top = pcb(col, root, part_id, w, d, silk, tex_dir, z0=2.0)
    mb = MeshBuilder("components")
    for x in (xi, xo):
        for y in ys:
            mb.cylinder((x, y, 1.0), 0.6, 2.0, "M_Metal_Tin", segments=6)  # solder side
    ins = header_up_y(mb, xi, ys, top)
    ends = header_up_y(mb, xo, ys, top)
    chip(mb, -6.6, 2.6, top, 10.0, 4.0, 1.6, 8, rot90=True)
    for i, n in enumerate("abcd"):
        y = 6.6 - i * 3.6
        mb.box_z0(5.4, y, top, 2.0, 1.2, 0.55, "M_Plastic_Black")
        smd_led(col, root, f"led_{n}", 1.0, y, top, "#ff3020", size=(2.0, 1.2, 0.8))
    outs = white_socket(mb, 11.6, 0.0, top, 5)
    power = header_up(mb, pxs, py, top)
    jumper(mb, (pxs[2] + pxs[3]) / 2, py, top)
    mb.build(col, root)
    ids = [f"IN{i}" for i in range(1, 8)] + ["GND", "VCC"] + [p["id"] for p in ULN_OUT] + [f"O{i}" for i in range(1, 8)]
    for pid, c in zip(ids, ins + power[:2] + outs + ends):
        make_pin(pid, root, col, c, direction="up")
    meta = pin_meta([(f"IN{i}", "digital", 5) for i in range(1, 8)] + [("GND", "gnd", 0), ("VCC", "power", 5, "VCC (5-12V)")])
    meta += [dict(p) for p in ULN_OUT] + [{"id": f"O{i}", "label": "ABCDEFG"[i - 1], "type": PASSIVE} for i in range(1, 8)]
    groups = [["VCC", "COM"]] + [[f"O{i + 1}", f"OUT{c}"] for i, c in enumerate("ABCD")]
    return root, dict(category="drivers", name="Stepper driver ULN2003 (blue, small)", budget="module",
                      fidelity="behavioural", pins=meta, sockets=ULN_SOCKET, properties={},
                      connectivity={"kind": "groups", "groups": groups},
                      description="The small ULN2003 board with all seven channels. IN1 to IN4 work a 28BYJ stepper on the white socket; E, F and G are free for lamps or relays.",
                      limits=["The jumper next to the power pins stays on."])


# --------------------------------------------------------------------------- A4988, DRV8825, TB6612

def _dip_board(part_id, front, back, w, d, rows, mask, tex_dir, cls="actuator", label_size=0.85):
    """A carrier with two rows of pins down: `front` along -Y, `back` along +Y, both left to right."""
    col = part_collection(part_id)
    root = make_root(part_id, col, skema_class=cls)
    silk = Silk(w, d, mask)
    xs = header_xs(len(front))
    for ids, y, s in ((front, -rows / 2, 1), (back, rows / 2, -1)):
        for spec, x in zip(ids, xs):
            silk.pad(x, y)
            silk.text(x, y + s * 2.1, spec[3] if len(spec) > 3 else spec[0], label_size, rot=90)
    top = pcb(col, root, part_id, w, d, silk, tex_dir)
    mb = MeshBuilder("components")
    contacts = header_down(mb, xs, -rows / 2) + header_down(mb, xs, rows / 2)
    pins(col, root, [s[0] for s in front + back], contacts)
    return col, root, mb, top


def _step_stick(mb, x, y, z, purple=False):
    """What sits on a driver carrier: chip with heat sink, current trimmer and capacitors."""
    mb.box_z0(x + 1.6, y, z, 5.0, 5.0, 0.9, "M_Chip")
    mb.box_z0(x + 1.6, y, z + 0.9, 8.6, 8.6, 1.2, "M_Metal_Steel")
    for i in range(5):
        mb.box_z0(x + 1.6, y + (i - 2) * 1.9, z + 2.1, 8.6, 0.8, 3.6, "M_Metal_Steel")
    mb.cylinder((x - 6.6, y, z + 0.6), 1.5, 1.2, "M_Metal_Tin", segments=20)
    mb.box((x - 6.6, y, z + 1.22), (2.2, 0.5, 0.05), "M_Hole")
    mb.box_z0(x + 8.2, y + (1.0 if purple else -1.0), z, 1.5, 2.6, 1.4, "M_Ceramic_Tan")


STEP_SOCKET = [{"kind": "stepper_4pin", "pins": ["A1", "A2", "B1", "B2"], "label": "the motor pins"}]


def _step_driver(part_id, drv, tex_dir):
    m = ["M0", "M1", "M2"] if drv else ["MS1", "MS2", "MS3"]
    front = [("ENABLE", "digital", 5, "EN")] + [(p, "digital", 5) for p in m] + [
        ("RESET", "digital", 5, "RST"), ("SLEEP", "digital", 5, "SLP"), ("STEP", "digital", 5), ("DIR", "digital", 5)]
    motor = ["B2", "B1", "A1", "A2"] if drv else ["B2", "B1", "A2", "A1"]
    logic = ("FAULT", "digital", 5, "FLT") if drv else ("VDD", "power", 5)
    back = [("VMOT", "power", 12), ("GND_M", "gnd", 0, "GND")] + [(p, PASSIVE, 0) for p in motor] + [logic, ("GND", "gnd", 0)]
    col, root, mb, top = _dip_board(part_id, front, back, 20.32, 15.24, 12.7, "M_PCB_Purple" if drv else "M_PCB_Red", tex_dir)
    _step_stick(mb, 0, 0, top, drv)
    mb.build(col, root)
    meta = pin_meta(front + back)
    shown = {"A1": "A1" if drv else "1A", "A2": "A2" if drv else "1B", "B1": "B1" if drv else "2A", "B2": "B2" if drv else "2B"}
    for p in meta:
        p["label"] = shown.get(p["id"], p["id"].replace("GND_M", "GND"))
        if p["type"] == PASSIVE:
            p.pop("voltage")
        if p["id"] in ("VMOT",):
            p["input_max_v"] = 45 if drv else 35
        elif p["id"] == "VDD":
            p["input_max_v"] = 5.5
    common = dict(category="drivers", budget="module", fidelity="behavioural", pins=meta, sockets=STEP_SOCKET,
                  connectivity={"kind": "groups", "groups": [["GND", "GND_M"]]})
    if drv:
        return root, dict(common, name="Stepper driver DRV8825", properties={"current_limit_a": 1.5},
                          description="Drives a NEMA 17 stepper from 8.2 V to 45 V: one rising edge on STEP is one step, DIR sets the way, M0 to M2 choose up to 1/32 steps.",
                          limits=["RESET and SLEEP must both be HIGH before it moves, as on the real board.",
                                  "The current limit is only shown: the coils do not get hot."])
    return root, dict(common, name="Stepper driver A4988", properties={"current_limit_a": 1.0},
                      description="Drives a NEMA 17 stepper from 8 V to 35 V: one rising edge on STEP is one step, DIR sets the way, MS1 to MS3 choose up to 1/16 steps.",
                      limits=["RESET is left open on the board: join it to SLEEP, or the motor stays still.",
                              "The current limit is only shown: the coils do not get hot."])


def build_a4988(part_id="driver_a4988", tex_dir=None):
    return _step_driver(part_id, False, tex_dir)


def build_drv8825(part_id="driver_drv8825", tex_dir=None):
    return _step_driver(part_id, True, tex_dir)


def build_tb6612(part_id="driver_tb6612", tex_dir=None):
    front = [("PWMA", "digital", 5), ("AIN2", "digital", 5), ("AIN1", "digital", 5), ("STBY", "digital", 5),
             ("BIN1", "digital", 5), ("BIN2", "digital", 5), ("PWMB", "digital", 5), ("GND", "gnd", 0)]
    back = [("VM", "power", 12), ("VCC", "power", 5), ("GND_2", "gnd", 0, "GND"), ("AO1", PASSIVE, 0), ("AO2", PASSIVE, 0),
            ("BO2", PASSIVE, 0), ("BO1", PASSIVE, 0), ("GND_3", "gnd", 0, "GND")]
    col, root, mb, top = _dip_board(part_id, front, back, 20.5, 18.0, 15.24, "M_PCB_Red", tex_dir)
    chip(mb, 0, 0, top, 8.0, 5.6, 1.4, 6)
    passives(mb, [(-7.4, 1.6), (-7.4, -1.6), (7.4, 1.6), (7.4, -1.6)], top)
    mb.build(col, root)
    meta = pin_meta(front + back)
    for p in meta:
        if p["type"] == PASSIVE:
            p.pop("voltage")
        if p["id"] == "VM":
            p["input_max_v"] = 15
        elif p["id"] == "VCC":
            p["input_max_v"] = 6
    return root, dict(category="drivers", name="Motor driver TB6612FNG", budget="module", fidelity="behavioural", pins=meta,
                      sockets=[{"kind": "stepper_4pin", "pins": ["AO1", "AO2", "BO1", "BO2"], "label": "the motor pins"}],
                      connectivity={"kind": "groups", "groups": [["GND", "GND_2", "GND_3"]]}, properties={"drop_v": 0.5},
                      description="Two DC motors or one stepper from 4.5 V to 13.5 V, smaller and cooler than an L298N. PWMA and PWMB set the speed.",
                      limits=["STBY must be HIGH, or both motors stay off."])


# --------------------------------------------------------------------------- TB6600

TB_LOGIC = ["ENA_N", "ENA_P", "DIR_N", "DIR_P", "PUL_N", "PUL_P"]
TB_POWER = ["B_N", "B_P", "A_N", "A_P", "GND", "VCC"]


def build_tb6600(part_id="driver_tb6600", tex_dir=None):
    """The 96 x 56 x 33 mm box: finned heat sink below, terminals and six switches along the front."""
    col = part_collection(part_id)
    root = make_root(part_id, col, skema_class="actuator")
    w, d = 96.0, 56.0
    mb = MeshBuilder("body")
    mb.box_z0(0, 0, 9.0, w, d, 4.0, "M_Aluminium")
    for i in range(14):
        mb.box_z0(0, -d / 2 + 1.5 + i * (d - 3.0) / 13, 0, w, 1.6, 9.0, "M_Aluminium")
    mb.box_z0(0, 0, 13.0, w - 8.0, d - 2.0, T, "M_PCB_Green")
    mb.box_z0(0, 6.6, 14.6, w - 10.0, d - 15.0, 18.4, "M_Plastic_Black")
    for sx in (-1, 1):
        for sy in (-1, 1):
            mb.cylinder((sx * (w / 2 - 2.6), sy * 22.0, 13.02), 1.8, 0.05, "M_Hole", segments=16, smooth=False)
    img = label_texture(f"{part_id}_label", 84.0, 39.0,
                        ["TB6600 STEPPER DRIVER   9-42 V  4 A", "S1 S2 S3:  ON ON OFF = 1    ON OFF ON = 2", "ON OFF OFF = 4    OFF ON OFF = 8",
                         "OFF OFF ON = 16    OFF OFF OFF = 32", "S4 S5 S6: motor current 0.5 A to 3.5 A"],
                        tex_dir, bg="#17181b", fg="#f0f0ec", px=1024, size=2.9)
    textured(f"M_{part_id}_Label", img, 0.0, 0.5)
    mb.decal((0, 6.6, 33.02), (84.0, 39.0), f"M_{part_id}_Label", facing="+z")
    z, y = 14.6, -d / 2 + 6.2
    pts = {}
    for ids, cx in ((TB_LOGIC, -4.6), (TB_POWER, 27.4)):
        tips = screw_terminal(mb, cx, y, z, 6, "-y", pitch=5.08, depth=9.0, height=11.0, mat="M_Plastic_Green")
        pts.update(zip(ids, tips))
    names = label_texture(f"{part_id}_names", 64.0, 2.6, ["ENA- ENA+ DIR- DIR+ PUL- PUL+   B-   B+   A-   A+   GND VCC"], tex_dir,
                          bg="#17181b", fg="#f0f0ec", px=1024, size=1.75)
    textured(f"M_{part_id}_Names", names, 0.0, 0.5)
    mb.decal((11.4, -14.02, 29.4), (64.0, 2.6), f"M_{part_id}_Names", facing="-y")
    # the six switches
    sx0 = -33.4
    mb.box_z0(sx0, y, z, 16.4, 9.0, 8.0, "M_Plastic_Red")
    mb.build(col, root)
    controls = []
    for i in range(6):
        x = sx0 + (i - 2.5) * PITCH
        on = i in (0, 1, 3, 4)
        sw = MeshBuilder(f"anim_sw{i + 1}")
        sw.box_z0(x, y, z + 5.0, 1.3, 1.6, 5.4, "M_Plastic_White")
        ob = sw.build(col, root, origin_mm=(x, y, z + 5.0), skema_anim="rotate", axis="x")
        ob.rotation_euler = (math.radians(-22 if on else 22), 0, 0)  # on leans away from the terminals
        c = press(f"sw{i + 1}", f"S{i + 1}", kind="switch", at=spot(x, y, z + 10.0, 2.4, 9.0))
        c["start"] = on
        controls.append(c)
    smd_led(col, root, "power", 41.0, -14.4, 14.6, "#38e05a", size=(2.0, 1.2, 1.2))
    for pid, c in pts.items():
        side_pin(col, root, pid, c, "-y")
    meta = [{"id": p, "label": p.replace("_N", "-").replace("_P", "+"), "type": PASSIVE} for p in TB_LOGIC + TB_POWER[:4]]
    meta += pin_meta([("GND", "gnd", 0), ("VCC", "power", 24, "VCC (9-42V)")])
    meta[-1]["input_max_v"] = 45
    return root, dict(category="drivers", name="Stepper driver TB6600 (4 A)", budget="module", fidelity="behavioural", pins=meta,
                      sockets=[{"kind": "stepper_4pin", "pins": ["A_P", "A_N", "B_P", "B_N"], "label": "the motor terminals"}],
                      controls=controls, properties={},
                      description="The box driver for bigger steppers, 9 V to 42 V. PUL, DIR and ENA each work as a pair of plus and minus, the switches S1 to S3 set the microsteps.",
                      limits=["S4 to S6 set the motor current, which is only shown.",
                              "With nothing on ENA the motor is on, as on the real one."])


# --------------------------------------------------------------------------- PCA9685 servo board

def build_pca9685(part_id="driver_pca9685", tex_dir=None):
    """62.5 x 25.4 mm: 16 rows of three pins at the front, the bus at both ends, a terminal for servo power."""
    col = part_collection(part_id)
    root = make_root(part_id, col, skema_class="actuator")
    w, d = 62.5, 25.4
    silk = Silk(w, d, "M_PCB_Blue")
    for sx in (-1, 1):
        for sy in (-1, 1):
            silk.hole(sx * (w / 2 - 3.2), sy * (d / 2 - 3.2), 1.3)
    ids = ["GND", "OE", "SCL", "SDA", "VCC", "VP"]
    shown = {"VP": "V+"}
    ys = [(2.5 - i) * PITCH for i in range(6)]
    xl, xr = -w / 2 + 1.6, w / 2 - 1.6
    for pid, y in zip(ids, ys):
        silk.text(xl + 1.9, y, shown.get(pid, pid), 0.85, align="LEFT")
        silk.text(xr - 1.9, y, shown.get(pid, pid), 0.85, align="RIGHT")
    chan_x = [(-19.05 + (i // 4) * 12.7) + (i % 4 - 1.5) * PITCH for i in range(16)]
    rows = {"CH": -5.6, "V": -5.6 - PITCH, "G": -5.6 - 2 * PITCH}
    for i, x in enumerate(chan_x):
        silk.text(x, rows["CH"] + 2.4, str(i), 1.1)
    silk.text(0.0, 0.2, "16 x 12-bit PWM", 1.3)
    silk.text(9.5, 10.6, "V+", 1.0)
    silk.text(9.5, 5.4, "GND", 1.0)
    top = pcb(col, root, part_id, w, d, silk, tex_dir, z0=2.0, px=1024)
    mb = MeshBuilder("components")
    left, right = header_up_y(mb, xl, ys, top), header_up_y(mb, xr, ys, top)
    pts = dict(zip(ids, left))
    pts.update(zip([f"{p}_2" for p in ids], right))
    for key, mat in (("CH", "M_Plastic_Yellow"), ("V", "M_Plastic_Red"), ("G", "M_Plastic_Black")):
        for g in range(4):
            mb.box_z0(-19.05 + g * 12.7, rows[key], top, 4 * PITCH, PITCH, 2.5, mat)
        for i, x in enumerate(chan_x):
            mb.box_z0(x, rows[key], top - T - 1.0, 0.64, 0.64, 6.0 + 2.5 + T + 1.0, "M_Metal_Gold")
            pts[f"{key}{i}"] = (x, rows[key], top + 8.5)
    tips = screw_terminal(mb, 0, 8.4, top, 2, "+y", pitch=3.5, depth=7.0, height=8.8, mat="M_Plastic_Blue")
    chip(mb, -13.4, 6.8, top, 9.7, 4.4, 1.1, 7)
    passives(mb, [(-21.6, 8.6), (-21.6, 6.6), (14.6, 8.0), (14.6, 6.0)], top)
    mb.build(col, root)
    smd_led(col, root, "power", 19.4, 8.4, top, "#38e05a")
    for pid, c in pts.items():
        make_pin(pid, root, col, c, direction="up")
    for pid, c in zip(("TERM_GND", "TERM_V"), tips):
        side_pin(col, root, pid, c, "+y")
    ground = lambda pid, lb: {"id": pid, "label": lb, "type": PASSIVE, "voltage": 0, "direction": "ground"}
    meta = pin_meta([("GND", "gnd", 0), ("OE", "digital", 5), ("SCL", "i2c", 5), ("SDA", "i2c", 5), ("VCC", "power", 5), ("VP", "power", 6, "V+")])
    meta += [{"id": f"{p}_2", "label": shown.get(p, p), "type": PASSIVE} for p in ids]
    meta += [{"id": "TERM_V", "label": "V+ terminal", "type": "terminal", "voltage": 6}, ground("TERM_GND", "GND terminal")]
    for i in range(16):
        meta += [{"id": f"CH{i}", "label": f"PWM {i}", "type": "pwm", "voltage": 5, "direction": "output"},
                 {"id": f"V{i}", "label": f"V+ {i}", "type": PASSIVE, "voltage": 6}, ground(f"G{i}", f"GND {i}")]
    groups = [["GND", "GND_2", "TERM_GND"] + [f"G{i}" for i in range(16)], ["VP", "VP_2", "TERM_V"] + [f"V{i}" for i in range(16)]]
    groups += [[p, f"{p}_2"] for p in ("OE", "SCL", "SDA", "VCC")]
    sockets = [{"kind": "servo", "pins": [f"G{i}", f"V{i}", f"CH{i}"], "label": f"channel {i}"} for i in range(16)]
    return root, dict(category="drivers", name="Servo driver PCA9685 (16 channels)", budget="small_board", fidelity="behavioural",
                      pins=meta, connectivity={"kind": "groups", "groups": groups}, sockets=sockets,
                      properties={"i2c_address": "0x40"},
                      description="Moves up to 16 servos over two wires (I2C). Servo power goes to the V+ terminal, the chip runs from VCC.",
                      limits=["The address is set with the property, not with solder pads.", "The 220 Ω resistors on the outputs are not simulated."])


# --------------------------------------------------------------------------- CNC shield

AXES = (("X", "D2", "D5", -13.0, 8.4), ("Y", "D3", "D6", -13.0, -8.4), ("Z", "D4", "D7", 15.0, 8.4), ("A", "D12", "D13", 15.0, -8.4))


def build_cnc_shield(part_id="shield_cnc_v3", tex_dir=None):
    """CNC shield V3 with four A4988 drivers in its sockets, motor headers beside them and a 12-36 V terminal."""
    def extra(lay):
        for name, _s, _d, x, y in AXES:
            lay.text(x - 14.6, y, name, 3.0, "#f4f4f0")
        lay.text(29.6, -9.6, "12-36V", 1.2, "#f4f4f0")
        lay.text(31.6, 13.8, "END STOPS", 1.0, "#f4f4f0", rot=90)

    col, root, parts, contacts = _base(part_id, "M_PCB_Red", tex_dir, "", "", extra=extra)
    pts, meta, pin_map, sockets = {}, [], {}, []
    for name, _s, _d, x, y in AXES:
        for sy in (-1, 1):
            parts.box_z0(x, y + sy * 6.35, T, 20.32, 2.4, 8.5, "M_Plastic_Black")
        parts.box_z0(x, y, T + 10.0, 20.32, 15.24, T, "M_PCB_Red")
        for i in range(8):
            for sy in (-1, 1):
                parts.box_z0(x + (i - 3.5) * PITCH, y + sy * 6.35, T + 8.5, 0.64, 0.64, 4.4, "M_Metal_Gold")
        _step_stick(parts, x, y, T + 10.0 + T)
        mx = x - 12.0
        ids = [f"{name}_{p}" for p in ("B2", "B1", "A1", "A2")]
        for pid, lb, c in zip(ids, ("2B", "2A", "1A", "1B"),
                              header_up_y(parts, mx, [y + (1.5 - i) * PITCH for i in range(4)], T)):
            pts[pid] = c
            meta.append({"id": pid, "label": f"{name} {lb}", "type": PASSIVE})
        sockets.append({"kind": "stepper_4pin", "pins": [f"{name}_{p}" for p in ("A1", "A2", "B1", "B2")], "label": f"axis {name}"})
    # end stops: signal and ground side by side
    for i, (name, pin) in enumerate((("X", "D9"), ("Y", "D10"), ("Z", "D11"))):
        y = 15.6 - i * PITCH
        for pid, lb, c, host in zip((f"END_{name}", f"END_{name}_G"), (f"{name} stop", "GND"),
                                    header_up(parts, [28.4, 28.4 + PITCH], y, T), (pin, "GND_1")):
            pts[pid] = c
            pin_map[pid] = host
            meta.append({"id": pid, "label": lb, "type": PASSIVE, **({"voltage": 0, "direction": "ground"} if host == "GND_1" else {})})
    tips = screw_terminal(parts, 30.4, -2.2, T, 2, "+x", pitch=5.0, depth=7.4, height=10.0, mat="M_Plastic_Blue")
    parts.build(col, root)
    _finish_pass_through(col, root, contacts)
    for pid, c in pts.items():
        make_pin(pid, root, col, c, direction="up")
    for pid, c in zip(("VMOT_GND", "VMOT"), tips):
        side_pin(col, root, pid, c, "+x")
    meta += [{"id": "VMOT", "label": "+ (12-36V)", "type": "terminal", "voltage": 12, "input_max_v": 35},
             {"id": "VMOT_GND", "label": "-", "type": "terminal", "voltage": 0, "direction": "ground"}]
    pin_map["VMOT_GND"] = "GND_1"
    uses = {"D2": "X step", "D3": "Y step", "D4": "Z step", "D5": "X direction", "D6": "Y direction", "D7": "Z direction",
            "D8": "enable", "D9": "X end stop", "D10": "Y end stop", "D11": "Z end stop", "D12": "A step", "D13": "A direction"}
    root_meta = _meta(part_id, "CNC shield V3 (4 stepper drivers)", [header_pin_meta(p) for p in HEADER_PIN_IDS] + meta,
                      mount=_mount_spec(True, uses=uses, extra_pins=list(pin_map), pin_map=pin_map),
                      info=_info("Four stepper motors from an Uno or Mega, with four A4988 drivers in the sockets. The board of small CNC machines and robot arms.",
                                 notes=["Plugs onto the headers of the board; the motor plugs go on the four rows of pins next to the drivers.", "Step: X D2, Y D3, Z D4, A D12. Direction: X D5, Y D6, Z D7, A D13.",
                                        "D8 LOW switches all four drivers on.", "End stops: X D9, Y D10, Z D11, each next to a ground pin.",
                                        "Motor supply on the blue terminal, 12 V to 36 V; its ground is the board ground."]),
                      properties={"microsteps": "1", "current_limit_a": 1.0},
                      description="Four stepper motors from an Uno or Mega. Step, direction and enable pins are already joined to the board.")
    root_meta["sockets"] = sockets
    root_meta["limits"] = ["The A axis has the jumpers for D12 and D13 on.", "The microstep jumpers are one setting for all four drivers.",
                           "The pins for spindle and coolant are used through the sockets of the shield."]
    return root, root_meta


# --------------------------------------------------------------------------- relay boards

def _relay_cube(mb, label, x, y, z):
    mb.box_z0(x, y, z, 15.4, 19.0, 15.3, "M_Plastic_Blue")
    mb.decal((x, y, z + 15.31), (15.0, 18.6), label, facing="+z")


def _relay_label(part_id, tex_dir):
    img = label_texture(f"{part_id}_label", 15.0, 18.6, ["5VDC", "10A 250VAC", "10A 125VAC", "10A 30VDC"], tex_dir,
                        bg="#1d4fa8", fg="#f0f0f0", px=256)
    textured(f"M_{part_id}_Label", img, 0.0, 0.45)
    return f"M_{part_id}_Label"


def build_relay_board(part_id="relay_4ch", n=4, w=75.0, d=55.0, tex_dir=None):
    """Blue relay board seen like in the shop: terminals along the back edge, the relays below them, a
    coupler and an LED for each channel, the pins in the middle of the front edge, JD-VCC beside them."""
    col = part_collection(part_id)
    root = make_root(part_id, col, skema_class="actuator")
    silk = Silk(w, d, "M_PCB_Blue")
    for sx in (-1, 1):
        for sy in (-1, 1):
            silk.hole(sx * (w / 2 - 3.0), sy * (d / 2 - 3.0), 1.5)
    ids = ["GND"] + [f"IN{i + 1}" for i in range(n)] + ["VCC"]
    hy = -d / 2 + 2.4
    hc = {2: 5.6, 4: 12.0, 8: 0.0}[n]
    xs = [hc + (i - (len(ids) - 1) / 2) * PITCH for i in range(len(ids))]
    for pid, x in zip(ids, xs):
        silk.text(x, hy + 3.3, pid, 0.95, rot=90)
    jx = {2: -11.0, 4: 27.0, 8: 50.0}[n]
    jxs = [jx + (i - 1) * PITCH for i in range(3)]
    for lb, x in zip(("JD", "VCC", "GND"), jxs):
        silk.text(x, hy + 3.0, lb, 0.85, rot=90)
    pitch = 16.4 if n == 2 else (w - 4.0) / n
    names = {2: (0.0, -9.6), 4: (-20.0, hy + 0.4), 8: (-42.0, hy + 0.4)}[n]
    if n > 2:
        silk.text(*names, f"{n} Relay Module", 2.4)
    ty, ry = d / 2 - 7.0, d / 2 - 21.6
    for k in range(n):
        x = (k - (n - 1) / 2) * pitch
        for o, lb in ((-5.0, "NO"), (0.0, "COM"), (5.0, "NC")):
            silk.text(x + o, d / 2 - 1.8, lb, 1.0)
        silk.text(x - 5.6, ry - 14.6, f"IN{k + 1}", 1.0)
    top = pcb(col, root, part_id, w, d, silk, tex_dir, z0=2.0, px=1024 if n > 2 else 512)
    mb = MeshBuilder("components")
    label = _relay_label(part_id, tex_dir)
    tips = {}
    for k in range(n):
        x = (k - (n - 1) / 2) * pitch
        pts = screw_terminal(mb, x, ty, top, 3, "+y", pitch=5.0, depth=7.6, height=10.0)
        tips.update(zip((f"NO{k + 1}", f"COM{k + 1}", f"NC{k + 1}"), pts))
        _relay_cube(mb, label, x, ry, top)
        yb = ry - 12.2
        mb.box_z0(x + 3.4, yb, top, 6.4, 4.6, 3.4, "M_Plastic_Black")  # optocoupler
        for s in (-1, 1):
            for o in (-1.27, 1.27):
                mb.box_z0(x + 3.4 + o, yb + s * 2.7, top, 0.6, 1.0, 0.5, "M_Metal_Tin")
        chip(mb, x - 3.0, yb, top, 2.9, 1.3, 1.0, 2)
        passives(mb, [(x - 6.4, yb + 1.0), (x - 6.4, yb - 0.6)], top)
        smd_led(col, root, f"status{k + 1}", x - 1.2, yb - 3.4 if n > 2 else yb + 2.2, top, "#ff3020")
    contacts = header_up(mb, xs, hy, top)
    header_up(mb, jxs, hy, top)
    jumper(mb, (jxs[0] + jxs[1]) / 2, hy, top)
    mb.build(col, root)
    smd_led(col, root, "power", jxs[0] - 4.0, hy, top, "#38e05a")
    for pid, c in zip(ids, contacts):
        make_pin(pid, root, col, c, direction="up")
    for pid, c in tips.items():
        side_pin(col, root, pid, c, "+y")
    meta = pin_meta([("GND", "gnd", 0)] + [(f"IN{i + 1}", "digital", 5) for i in range(n)] + [("VCC", "power", 5)]
                    + [(f"{p}{k}", "terminal", 250) for k in range(1, n + 1) for p in ("NO", "COM", "NC")])
    words = {2: "Two switches", 4: "Four switches", 8: "Eight switches"}[n]
    return root, dict(category="actuators", name=f"Relay module {n}-channel 5 V", budget="module" if n < 8 else "small_board", pins=meta,
                      fidelity="behavioural", properties={"trigger": "low", "coil_v": 5, "contact_a": 10},
                      description=f"{words} for lamps, pumps or locks, each worked by one pin. A LOW input switches it on.",
                      limits=["The click has no delay, and the contacts do not wear or spark.",
                              "The jumper between JD-VCC and VCC stays on, so the coils run from VCC."])


def build_relay_ssr(part_id="relay_ssr", tex_dir=None):
    """Solid state relay module with one G3MB-202P, 25 x 34 mm."""
    col = part_collection(part_id)
    root = make_root(part_id, col, skema_class="actuator")
    w, d = 25.0, 34.0
    silk = Silk(w, d, "M_PCB_Blue")
    for x, y in ((-9.8, -14.2), (9.8, -14.2), (-9.8, 14.2), (9.8, 14.2)):
        silk.hole(x, y, 1.4)
    ids, xs, hy = ["VCC", "GND", "CH1"], header_xs(3), -d / 2 + 2.2
    for lb, x in zip(("DC+", "DC-", "CH1"), xs):
        silk.text(x, hy + 3.4, lb, 1.0, rot=90)
    top = pcb(col, root, part_id, w, d, silk, tex_dir, z0=2.0)
    mb = MeshBuilder("components")
    contacts = header_up(mb, xs, hy, top)
    mb.box_z0(0, 1.4, top, 24.5, 5.5, 20.5, "M_Plastic_Black")
    img = label_texture(f"{part_id}_label", 22.0, 14.0, ["SOLID STATE RELAY", "2A 240VAC", "INPUT 5VDC"], tex_dir, bg="#141518", fg="#e8e8e4", px=256)
    textured(f"M_{part_id}_Label", img, 0.0, 0.45)
    mb.decal((0, 1.4 - 2.77, top + 11.0), (22.0, 14.0), f"M_{part_id}_Label", facing="-y")
    tips = screw_terminal(mb, 0, d / 2 - 6.0, top, 2, "+y", pitch=5.0, depth=7.6, height=10.0)
    chip(mb, 5.2, -6.2, top, 2.9, 1.3, 1.0, 2)
    passives(mb, [(-6.0, -5.0), (-6.0, -7.0), (-3.0, -6.0)], top)
    mb.build(col, root)
    smd_led(col, root, "status", 1.2, -6.2, top, "#ff3020")
    for pid, c in zip(ids, contacts):
        make_pin(pid, root, col, c, direction="up")
    for pid, c in zip(("OUT1", "OUT2"), tips):
        side_pin(col, root, pid, c, "+y")
    return root, dict(category="actuators", name="Solid state relay module (SSR)", budget="module", fidelity="behavioural",
                      pins=pin_meta([("VCC", "power", 5, "DC+"), ("GND", "gnd", 0, "DC-"), ("CH1", "digital", 5),
                                     ("OUT1", "terminal", 240), ("OUT2", "terminal", 240)]),
                      properties={"trigger": "low", "contact_a": 2},
                      description="Switches mains lamps and heaters without a click or a moving contact. A LOW on CH1 switches it on.",
                      limits=["A real one switches AC loads only; here it also switches DC.",
                              "It switches at once, not at the next zero crossing."])


def build_relay_bare(part_id="relay_srd05", tex_dir=None):
    """The blue relay alone, 19 x 15.5 x 15.3 mm, five legs on breadboard holes."""
    col = part_collection(part_id)
    root = make_root(part_id, col, skema_class="actuator")
    mb = MeshBuilder("body")
    mb.box_z0(0, 0, 0.3, 19.0, 15.5, 15.3, "M_Plastic_Blue")
    img = label_texture(f"{part_id}_label", 19.0, 15.5, ["5VDC", "10A 250VAC", "10A 30VDC"], tex_dir, bg="#1d4fa8", fg="#f0f0f0", px=256)
    textured(f"M_{part_id}_Label", img, 0.0, 0.45)
    mb.decal((0, 0, 15.62), (18.6, 15.1), f"M_{part_id}_Label", facing="+z")
    mb.build(col, root)
    h = PITCH / 2
    pts = {"COM": (-3 * PITCH, h), "COIL1": (-2 * PITCH, 5 * h), "COIL2": (-2 * PITCH, -5 * h),
           "NO": (3 * PITCH, 5 * h), "NC": (3 * PITCH, -5 * h)}
    legs = MeshBuilder("legs")
    for pid, (x, y) in pts.items():
        legs.box_z0(x, y, -LEG_BELOW, 0.9, 0.4, LEG_BELOW + 0.4, "M_Metal_Tin")
        make_pin(pid, root, col, (x, y, -LEG_BELOW), direction="down")
    legs.build(col, root)
    meta = [{"id": "COIL1", "label": "Coil", "type": PASSIVE}, {"id": "COIL2", "label": "Coil", "type": PASSIVE}]
    meta += pin_meta([(p, "passive", 250) for p in ("COM", "NO", "NC")])
    return root, dict(category="actuators", name="Relay 5 V (bare, SRD-05VDC)", budget="passive", fidelity="behavioural", pins=meta,
                      properties={"coil_v": 5, "coil_ohm": 70, "contact_a": 10},
                      description="A relay without a board. Its coil needs about 70 mA: switch it with a transistor and put a diode across the coil.",
                      limits=["A board pin works the coil here, but on real hardware 70 mA is too much for it: use a transistor.",
                              "The legs are moved by up to 1 mm, so that they fit the holes of a breadboard."])


# --------------------------------------------------------------------------- servo, gear motor, magnet

def build_servo_360(part_id="servo_360", tex_dir=None):
    """Continuous rotation micro servo (FS90R size, 23.2 x 12.5 x 22 mm) with a round disc on its shaft."""
    col = part_collection(part_id)
    root = make_root(part_id, col, skema_class="actuator")
    bw, bd, bh = 23.2, 12.5, 22.0
    mb = MeshBuilder("body")
    mb.box_z0(0, 0, 0, bw, bd, bh, "M_Plastic_Black")
    mb.box_z0(0, 0, 15.6, 32.3, bd, 2.4, "M_Plastic_Black")
    for sx in (-1, 1):
        mb.cylinder((sx * 13.9, 0, 16.8), 1.0, 2.5, "M_Hole", segments=12, smooth=False)
    ox = bw / 2 - 6.2
    mb.cylinder((ox, 0, bh + 1.7), 6.1, 3.4, "M_Plastic_Black", segments=28)
    mb.cylinder((ox - 6.4, 0, bh + 1.0), 2.8, 2.0, "M_Plastic_Black", segments=18)
    img = label_texture(f"{part_id}_label", 20.0, 9.0, ["360 SERVO", "CONTINUOUS"], tex_dir, bg="#141518", fg="#5ad0e6", px=256)
    textured(f"M_{part_id}_Label", img, 0.0, 0.4)
    mb.decal((0, -bd / 2 - 0.01, 8.0), (20.0, 9.0), f"M_{part_id}_Label", facing="-y")
    _cable(mb, -bw / 2, 0, 2.0, -bw / 2 - 60.0, ["M_Wire_Brown", "M_Wire_Red", "M_Wire_Orange"])
    contacts = _female_housing(mb, -bw / 2 - 74.0, 0, 2.0, 3)
    mb.build(col, root)
    z = bh + 3.4
    disc = MeshBuilder("anim_horn")
    disc.cylinder((ox, 0, z + 1.0), 3.4, 2.0, "M_Plastic_White", segments=20)
    disc.cylinder((ox, 0, z + 2.6), 10.5, 1.4, "M_Plastic_White", segments=40)
    for i in range(6):
        a = math.radians(i * 60)
        disc.cylinder((ox + 7.6 * math.cos(a), 7.6 * math.sin(a), z + 3.32), 0.8, 0.05, "M_Hole", segments=10, smooth=False)
    disc.box((ox + 4.6, 0, z + 3.33), (6.0, 1.0, 0.06), "M_Plastic_Red")
    disc.cylinder((ox, 0, z + 3.4), 1.4, 0.3, "M_Metal_Steel", segments=14)
    disc.build(col, root, origin_mm=(ox, 0, z), skema_anim="rotate", axis="z", continuous=True)
    ids = ["GND", "VCC", "SIG"]
    for pid, c in zip(ids, contacts):
        side_pin(col, root, pid, c, "-x")
    return root, dict(category="actuators", name="Continuous servo 360° (FS90R)", budget="module", fidelity="behavioural",
                      plug={"kind": "servo", "pins": ids},
                      pins=[{"id": "GND", "label": "GND (brown)", "type": "gnd", "voltage": 0},
                            {"id": "VCC", "label": "VCC (red)", "type": "power", "voltage": 5},
                            {"id": "SIG", "label": "SIG (orange)", "type": "digital", "voltage": 5}],
                      description="A servo that keeps turning, for wheels and winches. 90 stands still, 0 and 180 are full speed one way and the other.",
                      limits=["Load and stall current are not simulated.", "It stands still from 1460 µs to 1540 µs: a real one may need a small trim."],
                      properties={"stop_pulse_us": 1500, "full_pulse_us": 700, "rpm_no_load": 130})


def build_motor_n20(part_id="motor_n20", tex_dir=None):
    """N20 gear motor: 12 x 10 mm, 24 mm long, 3 mm shaft with one flat."""
    col = part_collection(part_id)
    root = make_root(part_id, col, skema_class="actuator")
    z = 5.0
    mb = MeshBuilder("body")
    can = flat_circle(6.0, 5.0, 5.0, n=32)
    mb.prism(can, -12.0, 15.0, "M_Metal_Steel", x_axis=True, at=(0, z))
    mb.cylinder((-12.6, 0, z), 3.6, 1.2, "M_Plastic_White", segments=20, rot_deg=(0, 90, 0))
    for x in (3.4, 8.2, 12.2):
        mb.box((x, 0, z), (0.8, 12.0, 10.0), "M_Metal_Brass")
    for y, r, x in ((2.4, 2.6, 5.0), (-2.2, 3.0, 6.6), (1.4, 3.4, 10.2)):
        mb.cylinder((x, y, z), r, 1.4, "M_Metal_Brass", segments=20, rot_deg=(0, 90, 0))
    for y in (-4.8, 4.8):
        mb.cylinder((7.8, y, z + (3.6 if y > 0 else -3.6)), 0.7, 9.0, "M_Metal_Steel", segments=8, rot_deg=(0, 90, 0))
    mb.cylinder((13.0, 0, z), 2.0, 0.8, "M_Metal_Brass", segments=18, rot_deg=(0, 90, 0))
    tips = wire_leads(mb, -13.2, 0, z, 26.0, gap=4.0)
    mb.build(col, root)
    shaft = MeshBuilder("anim_shaft")
    shaft.prism(flat_circle(1.5, 1.0, n=20), 13.4, 9.6, "M_Metal_Tin", x_axis=True, at=(0, z))
    shaft.build(col, root, origin_mm=(13.4, 0, z), skema_anim="rotate", axis="x", continuous=True)
    for pid, c in zip(("positive", "negative"), tips):
        side_pin(col, root, pid, c, "-x")
    return root, dict(category="actuators", name="Gear motor N20 (6 V, 100 rpm)", budget="module", fidelity="behavioural",
                      pins=pin_meta([("positive", "power", 6, "+ (red)"), ("negative", "gnd", 0, "- (black)")]),
                      description="A tiny motor with a metal gearbox: slow and strong, for small robots and grippers.",
                      limits=["The load on its shaft is not simulated."],
                      properties={"v_nominal": 6.0, "rpm_no_load": 100, "stall_a": 0.7})


def build_electromagnet(part_id="electromagnet", tex_dir=None):
    """Holding magnet 20 x 15 mm, 2.5 kg."""
    col = part_collection(part_id)
    root = make_root(part_id, col, skema_class="actuator")
    mb = MeshBuilder("body")
    mb.cylinder((0, 0, 7.5), 10.0, 15.0, "M_Metal_Steel", segments=40)
    mb.cylinder((0, 0, 15.02), 8.4, 0.05, "M_Plastic_Black", segments=40, smooth=False)
    mb.cylinder((0, 0, 15.05), 4.6, 0.1, "M_Metal_Steel", segments=32, smooth=False)
    mb.cylinder((0, 0, 15.12), 1.3, 0.05, "M_Hole", segments=16, smooth=False)
    tips = wire_leads(mb, -9.6, 0, 3.0, 34.0, gap=2.0)
    img = label_texture(f"{part_id}_label", 14.0, 6.0, ["DC 5V", "25N"], tex_dir, bg="#c9ccce", fg="#202226", px=128)
    textured(f"M_{part_id}_Label", img, 0.1, 0.4)
    curved_label(mb, 10.05, 8.0, 14.0, 6.0, f"M_{part_id}_Label")
    mb.build(col, root)
    emit_material("pull", "#ff8a2a")
    ring = MeshBuilder("light_pull")
    ring.cylinder((0, 0, 15.09), 5.2, 0.03, "M_Emit_pull", segments=32, smooth=False)
    ring.build(col, root, channel="single")
    for pid, c in zip(("positive", "negative"), tips):
        side_pin(col, root, pid, c, "-x")
    return root, dict(category="actuators", name="Electromagnet 5 V (25 N)", budget="module", fidelity="behavioural",
                      pins=pin_meta([("positive", "power", 5, "+ (red)"), ("negative", "gnd", 0, "- (black)")]),
                      description="Holds iron while it has power, for the hand of a robot arm. It needs a transistor or a relay.",
                      limits=["It shows its pull in newtons and glows while it is on. Of the parts in the scene it lifts only the steel disc."],
                      mount={"header": "magnet", "headerPins": []},
                      properties={"rated_voltage": 5, "force_n": 25, "current_a": 0.22})
