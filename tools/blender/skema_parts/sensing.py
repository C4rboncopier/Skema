"""Sensors, inputs and displays added in 0.5.0. Sizes follow the common boards of each kind; no logos."""
import math

from .breakout import Breakout, press, sense, slider, spot
from .char_displays import _digit
from .common import PITCH, MeshBuilder, make_pin, make_root, part_collection
from .inputs import _key_sheet
from .inputs_new import _legs
from .materials import emit_material, textured
from .module import T, chip, header_down_y, passives, pin_meta, pins, screw_terminal, side_pin, smd_led, wire_leads
from .texture2d import Layout, label_texture

V5 = 5


def _i2c(vcc="VCC", extra=()):
    return [(vcc, "power", V5), ("GND", "gnd", 0), ("SCL", "i2c", V5), ("SDA", "i2c", V5)] + list(extra)


# --------------------------------------------------------------------------- resistive strips

def build_flex(part_id="flex_sensor", tex_dir=None):
    """2.2 inch flex sensor standing on its two legs: a strip in six hinged pieces, so that it can bend."""
    col = part_collection(part_id)
    root = make_root(part_id, col, skema_class="sensor")
    w, n, seg = 6.35, 6, 9.4
    pts = [("1", -PITCH / 2, 0), ("2", PITCH / 2, 0)]
    _legs(col, root, pts, 3.0)
    base = MeshBuilder("body")
    base.box_z0(0, 0, 1.0, 6.6, 2.0, 4.0, "M_Plastic_Black")
    base.box_z0(0, 0, 5.0, w, 0.45, 8.0, "M_Ceramic_Tan")
    for s in (-1, 1):
        base.box_z0(s * PITCH / 2, -0.25, 5.0, 0.8, 0.06, 8.0, "M_Metal_Tin")
    base.build(col, root)
    parent, z = root, 13.0
    for i in range(n):
        m = MeshBuilder(f"anim_bend{i + 1}")
        m.box((0, 0, z + seg / 2), (w, 0.45, seg + 0.1), "M_Ceramic_Tan")
        m.box((0, -0.25, z + seg / 2), (4.6, 0.06, seg + 0.1), "M_Rubber")
        for k in range(2):
            m.box((0, -0.29, z + seg * (0.25 + 0.5 * k)), (4.2, 0.06, 2.6), "M_Metal_Tin")
        ob = m.build(col, root, origin_mm=(0, 0, z), skema_anim="rotate", axis="x")
        if parent is not root:  # each piece hangs on the one below it
            ob.parent = parent
            ob.location = (0, 0, seg / 1000)
        parent, z = ob, z + seg
    return root, dict(category="sensors", name="Flex sensor 2.2\"", budget="passive", fidelity="behavioural",
                      pins=[{"id": p, "label": p, "type": "passive"} for p in ("1", "2")],
                      description="A strip whose resistance grows as it bends: 25 kΩ flat and 100 kΩ at 90°. Use it with a 47 kΩ resistor as a divider.",
                      limits=["Bend it with its slider. It bends one way only."],
                      properties={"flat_ohm": 25000, "bent_ohm": 100000},
                      controls=[slider("bend", "Bend", 0, 90, 0, "°")])


def build_fsr(part_id="fsr402", tex_dir=None):
    """FSR 402: 18.3 mm round pad on a tail, lying flat; two legs down at the end of the tail."""
    col = part_collection(part_id)
    root = make_root(part_id, col, skema_class="sensor")
    x0, z = 38.0, 1.2
    lay = Layout((-9.5, -9.5, 9.5, 9.5), background="#e9e2cf")
    lay.disc(0, 0, 9.0, "#cfd2d4")
    lay.disc(0, 0, 7.4, "#2a2b30")
    for i in range(-3, 4):
        lay.rect(i * 1.9, 0, 0.5, 2 * math.sqrt(max(0.1, 6.6 ** 2 - (i * 1.9) ** 2)), "#4b4d55")
    textured(f"M_{part_id}_Pad", lay.render(f"{tex_dir}/{part_id}_pad.png", 256), 0.0, 0.5)
    mb = MeshBuilder("body")
    mb.cylinder((x0, 0, z), 9.15, 0.45, "M_Ceramic_Tan", segments=36, smooth=False)
    mb.box((x0 / 2 - 1.0, 0, z), (x0 - 12.0, 6.6, 0.45), "M_Ceramic_Tan")
    for s in (-1, 1):
        mb.box((x0 / 2 - 1.0, s * PITCH / 2, z + 0.24), (x0 - 12.0, 0.9, 0.05), "M_Metal_Tin")
    mb.box_z0(1.0, 0, 0, 7.0, 6.6, 2.6, "M_Plastic_Black")
    mb.build(col, root)
    face = MeshBuilder("ctrl_pad")
    face.decal((x0, 0, z + 0.25), (13.0, 13.0), f"M_{part_id}_Pad", facing="+z", uv_rect=(0.16, 0.16, 0.84, 0.84))
    face.build(col, root, origin_mm=(x0, 0, z + 0.25), skema_ctrl="press", axis="z", min=-0.1, max=0.0)
    pts = [("1", 0, PITCH / 2), ("2", 0, -PITCH / 2)]
    _legs(col, root, pts, 1.0)
    return root, dict(category="sensors", name="Force sensor FSR 402", budget="passive", fidelity="behavioural",
                      pins=[{"id": p, "label": p, "type": "passive"} for p in ("1", "2")],
                      description="A pad that lets more current through the harder it is pressed: no force is an open circuit, 1 N is about 6 kΩ and 10 N about 1 kΩ. For grippers and doors.",
                      limits=["Press it with its slider. Parts of the scene do not press it."],
                      properties={},
                      controls=[slider("force", "Force", 0, 20, 0, "N", step=0.1)])


# --------------------------------------------------------------------------- angle, compass, heat

def build_as5600(part_id="as5600", tex_dir=None):
    spec = _i2c(extra=[("OUT", "analog", V5), ("DIR", "digital", V5), ("PGO", "digital", V5)])
    b = Breakout(part_id, 23.0, 23.0, spec, "M_PCB_Black", tex_dir, title="ANGLE", title_at=(3.4, 9.4),
                 holes=[(9.0, 9.0, 1.3), (9.0, -9.0, 1.3)], label_size=0.85)
    x = 3.4
    b.mb.box_z0(x, 0, b.top, 5.0, 4.0, 1.4, "M_Chip")
    for i in range(4):
        for s in (-1, 1):
            b.mb.box_z0(x + (i - 1.5) * 1.27, s * 2.5, b.top, 0.45, 1.1, 0.5, "M_Metal_Tin")
    passives(b.mb, [(x, 5.6), (x, -5.6), (-1.4, 6.0)], b.top)
    for a in (45, 135, 225, 315):  # stands that hold the magnet over the chip
        b.mb.cylinder((x + 5.6 * math.cos(math.radians(a)), 5.6 * math.sin(math.radians(a)), b.top + 1.8), 0.5, 3.6, "M_Metal_Brass", segments=8)
    mag = MeshBuilder("anim_magnet")
    z = b.top + 3.0
    mag.cylinder((x, 0, z + 1.25), 3.0, 2.5, "M_Metal_Steel", segments=28)
    mag.cylinder((x, 0, z + 3.0), 6.6, 1.0, "M_Plastic_Grey", segments=36)
    mag.cylinder((x, 0, z + 6.0), 2.5, 5.0, "M_Metal_Tin", segments=20)
    mag.box((x + 3.8, 0, z + 3.53), (4.8, 0.9, 0.06), "M_Plastic_Red")
    mag.build(b.col, b.root, origin_mm=(x, 0, z), skema_anim="rotate", axis="z")
    return b.done(name="Angle sensor AS5600",
                  description="Reads how far a shaft is turned, without touching it: 4096 steps a turn over I2C, and as a voltage on OUT. For the joints of a robot arm.",
                  limits=["Turn its magnet with the slider. The burn commands and the filter settings are not simulated."],
                  properties={"i2c_address": "0x36"},
                  controls=[slider("angle", "Angle of the magnet", 0, 360, 0, "°")])


def build_qmc5883l(part_id="qmc5883l", tex_dir=None):
    def art(silk):
        silk.line(0.2, -5.2, 3.0, -5.2, 0.25, "#f4f4f0")
        silk.line(0.2, -5.2, 0.2, -2.4, 0.25, "#f4f4f0")
        silk.text(3.8, -5.2, "X", 0.8)
        silk.text(0.2, -1.7, "Y", 0.8)

    b = Breakout(part_id, 18.6, 13.9, _i2c(extra=[("DRDY", "digital", V5)]), "M_PCB_Blue", tex_dir, title="COMPASS", title_at=(1.0, 6.0),
                 title_size=0.8, holes=[(7.2, 4.6, 1.4), (7.2, -4.6, 1.4)], label_size=0.8, decorate=art)
    b.mb.box_z0(1.6, 1.8, b.top, 3.0, 3.0, 0.9, "M_Chip")
    b.mb.cylinder((0.6, 2.8, b.top + 0.91), 0.2, 0.03, "M_Plastic_Grey", segments=10, smooth=False)
    b.mb.box_z0(5.4, 0.4, b.top, 1.4, 2.6, 1.0, "M_Chip")
    passives(b.mb, [(-1.8, 5.4), (4.2, 5.4)], b.top)
    return b.done(name="Compass QMC5883L",
                  description="Knows which way is north: the earth's magnetic field on three axes over I2C.",
                  limits=["North is away from you in the room, along the board's Y arrow when it is placed unturned. Motors and magnets nearby do not disturb it."],
                  properties={"i2c_address": "0x0D"},
                  controls=[slider("heading", "Turn it", 0, 360, 0, "°")])


def build_max6675(part_id="max6675", tex_dir=None):
    """Thermocouple board 28 x 15.5 mm with its probe: a braided cable to a threaded tip."""
    spec = [("GND", "gnd", 0), ("VCC", "power", V5), ("SCK", "digital", V5), ("CS", "digital", V5), ("SO", "digital", V5)]
    w, d = 28.0, 15.5
    b = Breakout(part_id, w, d, spec, "M_PCB_Blue", tex_dir, title="MAX6675", title_at=(1.4, 6.5), title_size=1.0)
    chip(b.mb, 0.6, -0.4, b.top, 5.0, 4.0, 1.5, 4)
    passives(b.mb, [(0.6, 4.4), (-3.2, 5.6), (-3.2, -5.8)], b.top)
    tips = screw_terminal(b.mb, w / 2 - 4.4, 0, b.top, 2, "+x", pitch=5.0, depth=8.0, height=9.0)
    z = tips[0][2]
    for (x, y, _z), c in zip(tips, ("M_Wire_Blue", "M_Wire_Red")):
        b.mb.cylinder((x + 4.0, y * 0.8, z), 0.7, 9.0, c, segments=8, rot_deg=(0, 90, -y * 5 if y else 0))
    x0 = w / 2 + 7.0
    b.mb.cylinder((x0 + 24.0, 0, z), 1.9, 48.0, "M_Metal_Steel", segments=14, rot_deg=(0, 90, 0))
    for i in range(9):  # spring that keeps the cable from kinking
        b.mb.cylinder((x0 + 30.0 + i * 2.0, 0, z), 2.4, 0.9, "M_Metal_Tin", segments=14, rot_deg=(0, 90, 0))
    b.mb.cylinder((x0 + 51.0, 0, z), 4.6, 6.0, "M_Metal_Steel", segments=6, rot_deg=(0, 90, 0), smooth=False)
    for i in range(6):
        b.mb.cylinder((x0 + 55.0 + i * 1.6, 0, z), 3.0 if i % 2 else 2.6, 1.6, "M_Metal_Tin", segments=18, rot_deg=(0, 90, 0))
    b.mb.cylinder((x0 + 65.0, 0, z), 2.0, 3.6, "M_Metal_Steel", segments=16, rot_deg=(0, 90, 0))
    sense(b.col, b.root, "heat", (x0 + 66.0, 0, z), kind="heat", fov_deg=180.0, range_m=0.0)
    return b.done(name="Thermocouple MAX6675 with probe",
                  description="Measures heat up to 1024 °C in steps of 0.25 °C over three wires, for ovens and hot ends.",
                  limits=["The tip has the heat of the room; its slider makes it hotter. A new value is ready every 0.22 s, as on the real chip."],
                  properties={}, controls=[slider("hotter", "Tip hotter than the room", 0, 1000, 0, "°C")])


def build_mlx90614(part_id="mlx90614", tex_dir=None):
    b = Breakout(part_id, 17.2, 11.5, _i2c(), "M_PCB_Blue", tex_dir, title="", label_size=0.8)
    x = 3.4
    b.mb.cylinder((x, 0, b.top + 0.4), 4.6, 0.8, "M_Metal_Tin", segments=32)
    b.mb.cylinder((x, 0, b.top + 2.4), 4.05, 4.0, "M_Metal_Steel", segments=32)
    b.mb.cylinder((x, 0, b.top + 4.42), 1.8, 0.05, "M_Hole", segments=24, smooth=False)
    passives(b.mb, [(-1.8, 4.6), (-1.8, -4.6)], b.top)
    sense(b.col, b.root, "heat", (x, 0, b.top + 4.5), kind="heat", fov_deg=90.0, range_m=1.0)
    return b.done(name="Infrared thermometer MLX90614",
                  description="Measures the heat of a thing without touching it, from -70 °C to 380 °C, and the air around it, over I2C.",
                  limits=["What it looks at has the heat of the room; its slider makes it hotter or colder."],
                  properties={"i2c_address": "0x5A"},
                  controls=[slider("hotter", "Object hotter than the room", -50, 350, 0, "°C", step=0.5)])


# --------------------------------------------------------------------------- distance and movement

def build_sharp_ir(part_id="ir_distance_gp2y0a21", tex_dir=None):
    """GP2Y0A21: 29.5 x 13.5 mm face with two lenses looking along +X, ears with holes 37 mm apart."""
    col = part_collection(part_id)
    root = make_root(part_id, col, skema_class="sensor")
    mb = MeshBuilder("body")
    mb.box_z0(0, 0, 0, 7.6, 29.5, 13.0, "M_Plastic_Black")
    for s in (-1, 1):
        mb.box_z0(-2.4, s * 18.4, 2.8, 2.6, 7.6, 7.4, "M_Plastic_Black")
        mb.cylinder((-1.05, s * 18.5, 6.5), 1.6, 0.06, "M_Hole", segments=16, rot_deg=(0, 90, 0), smooth=False)
    for y, r in ((-9.9, 3.0), (9.9, 4.6)):
        mb.cylinder((5.0, y, 7.0), r + 1.0, 2.6, "M_Plastic_Black", segments=28, rot_deg=(0, 90, 0))
        mb.cylinder((6.34, y, 7.0), r, 0.1, "M_Glass", segments=28, rot_deg=(0, 90, 0), smooth=False)
    mb.box_z0(-6.0, 0, 1.0, 5.0, 10.1, 6.0, "M_Plastic_White")
    tips = wire_leads(mb, -8.4, 0, 4.0, 30.0, colors=("M_Wire_Yellow", "M_Wire_Black", "M_Wire_Red"), gap=2.0)
    mb.build(col, root)
    ids = ["VO", "GND", "VCC"]
    for pid, c in zip(ids, tips):
        side_pin(col, root, pid, c, "-x")
    sense(col, root, "beam", (6.5, 0, 7.0), rot=(0, 90, 0), kind="distance", fov_deg=5.0, range_m=0.8)
    return root, dict(category="sensors", name="IR distance sensor GP2Y0A21", budget="module", fidelity="behavioural",
                      pins=[{"id": "VO", "label": "Vo (yellow)", "type": "analog", "voltage": 5},
                            {"id": "GND", "label": "GND (black)", "type": "gnd", "voltage": 0},
                            {"id": "VCC", "label": "Vcc (red)", "type": "power", "voltage": 5}],
                      description="Measures 10 cm to 80 cm as a voltage: 2.3 V when near and 0.4 V when far.",
                      limits=["Below 7 cm the voltage falls again, as on the real one, so near looks like far.",
                              "Its slider holds something in front of it; at 0 it looks at the room."],
                      properties={},
                      controls=[slider("distance", "Hand in front (0 = none)", 0, 80, 0, "cm")])


def build_radar(part_id="radar_rcwl0516", tex_dir=None):
    spec = [("3V3", "power", 3.3), ("GND", "gnd", 0), ("OUT", "digital", 3.3), ("VIN", "power", V5), ("CDS", "analog", 3.3)]

    def art(silk):
        for i in range(7):  # the wavy aerial
            silk.line(3.0 + i * 2.0, 6.0 if i % 2 else 1.4, 5.0 + i * 2.0, 1.4 if i % 2 else 6.0, 0.9, "#d9b35a")
        silk.box(9.6, -4.2, 12.0, 6.0, "#d9b35a", 0.7)

    b = Breakout(part_id, 35.9, 17.3, spec, "M_PCB_Green", tex_dir, title="RCWL-0516", title_at=(-6.0, 7.4), title_size=0.9, decorate=art)
    chip(b.mb, -6.2, -0.6, b.top, 8.6, 3.9, 1.5, 8, rot90=False)
    b.mb.box_z0(1.6, -3.6, b.top, 1.3, 2.9, 1.0, "M_Chip")
    passives(b.mb, [(0.0, 3.0), (0.0, 5.0), (-11.0, 5.6), (-6.0, 4.6)], b.top)
    return b.done(name="Radar motion sensor RCWL-0516",
                  description="Feels movement by radar, also through thin walls and plastic: OUT goes HIGH for two seconds.",
                  limits=["It feels people that walk in the room, all around it, up to its range.", "3V3 is an output of 3.3 V for small loads. CDS is not simulated."],
                  properties={"range_m": 5, "delay_s": 2}, controls=[press("wave", "Wave a hand")])


def build_optical_endstop(part_id="endstop_optical", tex_dir=None):
    spec = [("VCC", "power", V5), ("GND", "gnd", 0), ("OUT", "digital", V5)]
    w, d = 33.0, 12.0
    b = Breakout(part_id, w, d, spec, "M_PCB_Red", tex_dir, title="ENDSTOP", title_at=(0.4, -5.0), title_size=0.9, holes=[(-6.8, 3.4, 1.5), (14.6, 3.9, 1.3)])
    x, z = 6.6, b.top
    b.mb.box_z0(x, 0, z, 12.2, 6.3, 2.6, "M_Plastic_Black")
    for s in (-1, 1):
        b.mb.box_z0(x + s * 4.0, 0, z + 2.6, 4.2, 6.3, 8.2, "M_Plastic_Black")
        b.mb.box((x + s * 1.88, 0, z + 7.8), (0.06, 1.0, 3.0), "M_Hole")
    passives(b.mb, [(-3.0, 1.8), (-3.0, -0.4), (-3.0, -2.6)], z)
    b_led = (-6.6, -1.6)
    smd_led(b.col, b.root, "do", *b_led, z, "#ff3020")
    vane = MeshBuilder("anim_vane")  # a tongue that swings into the slot
    vane.box((x, -4.6, z + 15.4), (1.0, 11.0, 2.0), "M_Plastic_White")
    vane.box((x, 0, z + 10.6), (1.0, 3.4, 8.8), "M_Plastic_White")
    vane.cylinder((x, -9.4, z + 15.4), 1.5, 2.2, "M_Metal_Steel", segments=14, rot_deg=(0, 90, 0))
    ob = vane.build(b.col, b.root, origin_mm=(x, -9.4, z + 15.4), skema_anim="rotate", axis="x")
    ob.rotation_euler = (math.radians(70), 0, 0)  # out of the slot until it is put in
    return b.done(name="Optical end stop",
                  description="A light gate for the end of a slide: OUT is LOW while the slot is free and HIGH while something is in it.",
                  limits=["Put the tongue in with its switch. Moving parts of the scene do not."],
                  properties={}, controls=[press("blocked", "Tongue in the slot", kind="switch", at=spot(x, 0, z + 12.0, 13, 9))])


def build_mech_endstop(part_id="endstop_mechanical", tex_dir=None):
    spec = [("VCC", "power", V5), ("GND", "gnd", 0), ("OUT", "digital", V5)]
    w, d = 40.0, 16.0
    b = Breakout(part_id, w, d, spec, "M_PCB_Red", tex_dir, title="ENDSTOP", title_at=(5.0, -6.6), title_size=1.0,
                 holes=[(-9.0, 5.2, 1.6), (-9.0, -5.2, 1.6), (17.4, 5.4, 1.4), (17.4, -5.4, 1.4)])
    x, z = 5.6, b.top
    b.mb.box_z0(x, 1.0, z, 20.0, 6.4, 10.2, "M_Plastic_Black")
    for sx in (-1, 1):
        b.mb.cylinder((x + sx * 4.75, -2.21, z + 2.9), 1.25, 0.1, "M_Hole", segments=16, rot_deg=(90, 0, 0), smooth=False)
    b.mb.box_z0(x + 1.0, 1.0, z + 10.2, 2.0, 1.6, 0.8, "M_Plastic_Red")
    passives(b.mb, [(-6.4, 1.6), (-6.4, -1.0)], z)
    smd_led(b.col, b.root, "do", -6.4, -3.6, z, "#ff3020")
    lever = MeshBuilder("anim_lever")
    lever.box((x - 0.5, 1.0, z + 12.4), (19.0, 4.0, 0.35), "M_Metal_Steel", rot_deg=(0, 9, 0))
    lever.box((x + 8.6, 1.0, z + 10.7), (0.6, 4.0, 1.4), "M_Metal_Steel")
    lever.build(b.col, b.root, origin_mm=(x + 8.6, 1.0, z + 10.7), skema_anim="rotate", axis="y")
    return b.done(name="Mechanical end stop",
                  description="A click switch on a board, for the end of a slide or the zero of a robot joint: OUT is HIGH, and LOW while pressed.",
                  limits=["Press its lever by hand. Moving parts of the scene do not press it."],
                  properties={}, controls=[press("lever", "Press the lever", at=spot(x - 3.0, 1.0, z + 13.0, 13, 8))])


# --------------------------------------------------------------------------- clock and soil

def build_ds3231(part_id="rtc_ds3231", tex_dir=None):
    spec = [("32K", "digital", V5), ("SQW", "digital", V5), ("SCL", "i2c", V5), ("SDA", "i2c", V5), ("VCC", "power", V5), ("GND", "gnd", 0)]
    w, d = 38.0, 22.0
    b = Breakout(part_id, w, d, spec, "M_PCB_Blue", tex_dir, title="CLOCK", title_at=(-9.6, 9.6), title_size=0.9,
                 holes=[(sx * 16.6, sy * 9.0, 1.2) for sx in (1,) for sy in (-1, 1)])
    b.mb.cylinder((6.6, 0, b.top + 1.6), 10.6, 3.2, "M_Plastic_Black", segments=40)
    b.mb.cylinder((6.6, 0, b.top + 3.6), 10.0, 1.2, "M_Metal_Steel", segments=40)
    b.mb.box_z0(6.6, 0, b.top + 4.1, 21.4, 4.0, 0.4, "M_Metal_Tin")
    img = label_texture(f"{part_id}_cell", 12.0, 5.0, ["CR2032  3V"], tex_dir, bg="#a9acae", fg="#3c4044", px=128)
    textured(f"M_{part_id}_Cell", img, 0.6, 0.4)
    b.mb.decal((6.6, -5.6, b.top + 4.22), (9.0, 3.75), f"M_{part_id}_Cell", facing="+z")
    chip(b.mb, -8.6, 0, b.top, 5.0, 7.5, 2.0, 4)
    smd_led(b.col, b.root, "power", -7.0, -8.4, b.top, "#ff3020")
    passives(b.mb, [(-9.8, -8.4), (-5.0, 7.6)], b.top)
    return b.done(name="Clock DS3231 with battery",
                  description="Keeps the date and time over I2C, to the second, with an alarm on SQW and its own thermometer.",
                  limits=["It starts at the date and time of its settings at each run, so a run is always the same.",
                          "The memory chip on the real board and the 32K output are not simulated."],
                  properties={"i2c_address": "0x68", "start_time": "2027-01-01 12:00:00"})


def build_soil_cap(part_id="soil_capacitive", tex_dir=None):
    """Capacitive probe 98 x 23 mm standing in the pot: the lower 60 mm go into the soil."""
    col = part_collection(part_id)
    root = make_root(part_id, col, skema_class="sensor")
    w, up, down = 23.0, 32.0, 62.0
    lay = Layout((0, 0, w, up + down), background="#17181c")
    lay.text(w / 2, 40, "SOIL", 3.6, "#f2f2ee", rot=90)
    lay.text(w / 2, 22, "CAPACITIVE", 2.2, "#f2f2ee", rot=90)
    lay.line(1.5, down - 1.0, w - 1.5, down - 1.0, 0.7, "#f2f2ee")
    textured(f"M_{part_id}_Face", lay.render(f"{tex_dir}/{part_id}_face.png", 512), 0.0, 0.4)
    mb = MeshBuilder("body")
    mb.box((0, 0, up / 2 - (down - 8.0) / 2), (w, T, up + down - 8.0), "M_PCB_Black")
    for i in range(4):  # the point
        ww = w * (1 - (i + 1) / 5)
        mb.box((0, 0, -down + 8.0 - (i + 0.5) * 2.0), (ww, T, 2.0), "M_PCB_Black")
    mb.decal((0, -T / 2 - 0.01, (up - down + 8.0) / 2), (w, up + down - 8.0), f"M_{part_id}_Face", facing="-y",
             uv_rect=(0, 8.0 / (up + down), 1, 1))
    mb.box((-3.0, -T / 2 - 0.7, 14.0), (5.0, 1.4, 4.0), "M_Chip")
    mb.box((4.6, -T / 2 - 0.5, 14.0), (3.0, 1.0, 1.6), "M_Chip")
    mb.box((0, -T / 2 - 2.6, up - 4.6), (10.0, 5.2, 6.4), "M_Plastic_White")
    tips = []
    for i, c in enumerate(("M_Wire_Yellow", "M_Wire_Red", "M_Wire_Black")):
        x = (i - 1) * 2.0
        mb.cylinder((x, -3.4, up + 13.0), 0.6, 30.0, c, segments=6)
        mb.cylinder((x, -3.4, up + 30.0), 0.3, 4.0, "M_Metal_Tin", segments=6)
        tips.append((x, -3.4, up + 32.0))
    mb.build(col, root)
    ids = ["AOUT", "VCC", "GND"]
    for pid, c in zip(ids, tips):
        make_pin(pid, root, col, c, direction="up")
    return root, dict(category="sensors", name="Soil moisture sensor, capacitive", budget="module", fidelity="behavioural",
                      pins=pin_meta([("AOUT", "analog", 3.3), ("VCC", "power", V5), ("GND", "gnd", 0)]),
                      description="Feels how wet the soil is without bare metal, so it does not rust: about 2.8 V when dry and 1.2 V in water.",
                      limits=["Stand it in a plant pot. It reads the soil at its own place."],
                      properties={"dry_v": 2.8, "wet_v": 1.2})


# --------------------------------------------------------------------------- inputs

def build_arcade(part_id="button_arcade", tex_dir=None):
    """30 mm arcade button standing on its micro switch, two wires."""
    col = part_collection(part_id)
    root = make_root(part_id, col, skema_class="input")
    mb = MeshBuilder("body")
    mb.box_z0(0, 0, 0, 20.0, 6.4, 10.2, "M_Plastic_Black")
    mb.cylinder((0, 0, 17.0), 9.0, 14.0, "M_Plastic_White", segments=28)
    mb.cylinder((0, 0, 29.0), 13.6, 14.0, "M_Plastic_White", segments=36)
    for i in range(5):
        mb.cylinder((0, 0, 24.0 + i * 2.4), 14.2, 1.0, "M_Plastic_White", segments=36)
    mb.cylinder((0, 0, 33.0), 17.0, 4.0, "M_Plastic_Black", segments=6, smooth=False)
    mb.cylinder((0, 0, 37.6), 16.5, 2.6, "M_Plastic_Red", segments=44, radius2=14.6)
    mb.cylinder((0, 0, 38.95), 12.6, 0.06, "M_Hole", segments=40, smooth=False)
    tips = wire_leads(mb, -9.6, 0, 3.0, 30.0, gap=4.0)
    mb.build(col, root)
    cap = MeshBuilder("ctrl_cap")
    cap.cylinder((0, 0, 40.6), 12.0, 5.2, "M_Plastic_Red", segments=40)
    cap.cylinder((0, 0, 43.7), 12.0, 1.0, "M_Plastic_Red", segments=40, radius2=11.0)
    cap.build(col, root, origin_mm=(0, 0, 40.0), skema_ctrl="press", axis="z", min=-2.5, max=0.0)
    for pid, c in zip(("1", "2"), tips):
        side_pin(col, root, pid, c, "-x")
    return root, dict(category="input", name="Arcade button 30 mm", budget="module", fidelity="behavioural",
                      pins=[{"id": p, "label": p, "type": "passive"} for p in ("1", "2")],
                      description="A big round push button for games and machines: its two wires are joined while you press it.",
                      limits=["The contact does not bounce."],
                      properties={},
                      controls=[dict(press("press", "Press", ["1", "2"], at=dict(spot(0, 0, 44.2, 26), featureId="cap")))])


def build_rocker(part_id="switch_rocker", tex_dir=None):
    """KCD1 rocker switch, 21 x 15 mm, standing on its back with two wires."""
    col = part_collection(part_id)
    root = make_root(part_id, col, skema_class="input")
    mb = MeshBuilder("body")
    mb.box_z0(0, 0, 0, 19.0, 13.0, 13.0, "M_Plastic_Black")
    mb.box_z0(0, 0, 13.0, 21.0, 15.0, 2.0, "M_Plastic_Black")
    mb.box_z0(0, 0, 15.0, 17.4, 11.4, 0.05, "M_Hole")
    tips = wire_leads(mb, -9.4, 0, 3.0, 28.0, gap=4.0)
    mb.build(col, root)
    img = label_texture(f"{part_id}_label", 16.0, 11.0, ["I        O"], tex_dir, bg="#b3211b", fg="#f4f4f0", px=128, size=3.6)
    textured(f"M_{part_id}_Label", img, 0.0, 0.4)
    rocker = MeshBuilder("anim_rocker")
    rocker.box((0, 0, 15.6), (16.0, 11.0, 3.4), "M_Plastic_Red")
    rocker.decal((0, 0, 17.32), (16.0, 11.0), f"M_{part_id}_Label", facing="+z")
    ob = rocker.build(col, root, origin_mm=(0, 0, 14.0), skema_anim="rotate", axis="y")
    ob.rotation_euler = (0, math.radians(9), 0)  # off: the side with the O is down
    for pid, c in zip(("1", "2"), tips):
        side_pin(col, root, pid, c, "-x")
    return root, dict(category="input", name="Rocker switch", budget="module", fidelity="behavioural",
                      pins=[{"id": p, "label": p, "type": "passive"} for p in ("1", "2")],
                      description="An on and off switch for a whole circuit: its two wires stay joined until you switch it back.",
                      limits=["The contact does not bounce."], properties={},
                      controls=[press("on", "On", ["1", "2"], at=spot(0, 0, 17.6, 18, 13), kind="switch")])


def build_estop(part_id="button_estop", tex_dir=None):
    """Emergency stop in its yellow box, 72 x 72 mm: red mushroom 40 mm, one contact that opens and one that closes."""
    col = part_collection(part_id)
    root = make_root(part_id, col, skema_class="input")
    mb = MeshBuilder("body")
    mb.box_z0(0, 0, 0, 72.0, 72.0, 26.0, "M_Plastic_Grey")
    mb.box_z0(0, 0, 26.0, 72.0, 72.0, 24.0, "M_Plastic_Yellow")
    for sx in (-1, 1):
        for sy in (-1, 1):
            mb.cylinder((sx * 29.0, sy * 29.0, 50.02), 3.0, 0.06, "M_Hole", segments=16, smooth=False)
    lay = Layout((-29, -29, 29, 29), background="#e8b820")
    lay.disc(0, 0, 28.5, "#f2d23c")
    lay.text(0, 24.2, "EMERGENCY", 4.4, "#17181c")
    lay.text(0, -24.4, "STOP", 5.0, "#17181c")
    textured(f"M_{part_id}_Ring", lay.render(f"{tex_dir}/{part_id}_ring.png", 512), 0.0, 0.5)
    mb.decal((0, 0, 50.03), (58.0, 58.0), f"M_{part_id}_Ring", facing="+z")
    mb.cylinder((0, 0, 52.0), 14.5, 4.0, "M_Metal_Steel", segments=36)
    tips = wire_leads(mb, -36.0, 0, 8.0, 30.0, colors=("M_Wire_Red", "M_Wire_Red", "M_Wire_Black", "M_Wire_Black"), gap=5.0)
    mb.build(col, root)
    cap = MeshBuilder("ctrl_cap")
    cap.cylinder((0, 0, 59.0), 11.0, 14.0, "M_Plastic_Red", segments=32)
    cap.cylinder((0, 0, 67.0), 20.0, 8.0, "M_Plastic_Red", segments=44, radius2=19.0)
    cap.cylinder((0, 0, 72.0), 19.0, 2.0, "M_Plastic_Red", segments=44, radius2=15.0)
    cap.build(col, root, origin_mm=(0, 0, 60.0), skema_ctrl="press", axis="z", min=-4.0, max=0.0)
    ids = ["NO_2", "NO_1", "NC_2", "NC_1"]  # tips run along +Y, the red pair first
    for pid, c in zip(ids, tips):
        side_pin(col, root, pid, c, "-x")
    return root, dict(category="input", name="Emergency stop button", budget="module", fidelity="behavioural",
                      pins=[{"id": p, "label": lb, "type": "passive"} for p, lb in
                            (("NC_1", "NC 1"), ("NC_2", "NC 2"), ("NO_1", "NO 1"), ("NO_2", "NO 2"))],
                      description="Stays down when hit, until you turn it back. NC opens at once, to cut the power of motors; NO closes, to tell the board.",
                      limits=["Click it again to turn it back up."], properties={},
                      controls=[press("stop", "Pressed", at=dict(spot(0, 0, 73.0, 40), featureId="cap"), kind="switch")])


def build_keypad_1x4(part_id="keypad_1x4", tex_dir=None):
    """Membrane strip with four keys, 69 x 20 mm; the ribbon leaves at the left end of the strip."""
    col = part_collection(part_id)
    root = make_root(part_id, col, skema_class="input")
    w, d, t = 69.0, 20.0, 0.8
    keys = ["1", "2", "3", "4"]
    mat, uv = _key_sheet(f"{part_id}_keys", [keys], [["#1d4fa8"] * 4], tex_dir)
    sheet = MeshBuilder("sheet")
    sheet.box_z0(0, 0, 0, w, d, t, "M_Plastic_Black")
    ids = ["COM", "K1", "K2", "K3", "K4"]
    rw, rl = len(ids) * PITCH, 60.0
    sheet.box_z0(0, d / 2 + rl / 2, 0, rw, rl, 0.3, "M_Ceramic_Tan")
    hy = d / 2 + rl
    sheet.box((0, hy + 7.0, 1.27), (rw, 14.0, PITCH), "M_Plastic_Black")
    contacts = []
    for i in range(len(ids)):
        x = (i - (len(ids) - 1) / 2) * PITCH
        sheet.box((x, hy + 14.01, 1.27), (1.0, 0.05, 1.0), "M_Hole")
        contacts.append((x, hy + 14.0, 1.27))
    sheet.build(col, root)
    for c, k in enumerate(keys):
        x = (c - 1.5) * 16.0
        key = MeshBuilder(f"ctrl_key_{k}")
        key.box_z0(x, 0, t, 12.0, 12.0, 0.3, "M_Plastic_Black")
        key.decal((x, 0, t + 0.305), (12.0, 12.0), mat, facing="+z", uv_rect=uv(0, c))
        key.build(col, root, origin_mm=(x, 0, t), skema_ctrl="press", axis="z", min=-0.2, max=0.0, key=k)
    for pid, cp in zip(ids, contacts):
        side_pin(col, root, pid, cp, "+y")
    return root, dict(category="input", name="Keypad 1x4 membrane", budget="module", fidelity="logic-level",
                      pins=pin_meta([(p, "digital", 5) for p in ids]),
                      description="Four flat keys in a row: each joins its own pin to COM while you press it.",
                      limits=["Click its keys while it runs. Two keys at once join both pins."],
                      properties={"layout": [keys], "rows": ["COM"], "cols": ids[1:]})


# --------------------------------------------------------------------------- displays

def build_seg7_8digit(part_id="seg7_8digit_max7219", tex_dir=None):
    """Eight 0.36 inch digits with a MAX7219, 82 x 15 mm. Digit 0 of the chip is the one on the right."""
    spec = [("VCC", "power", V5), ("GND", "gnd", 0), ("DIN", "digital", V5), ("CS", "digital", V5), ("CLK", "digital", V5)]
    w, d = 82.0, 16.0
    b = Breakout(part_id, w, d, spec, "M_PCB_Blue", tex_dir, cls="display", label_size=0.9, px=1024,
                 holes=[(sx * 32.4, sy * 6.0, 1.1) for sx in (-1, 1) for sy in (-1, 1)])
    for s in (-1, 1):
        b.mb.box_z0(s * 15.1, 0, b.top, 30.0, 14.0, 7.0, "M_Plastic_White")
        b.mb.box_z0(s * 15.1, 0, b.top + 7.0, 30.0, 14.0, 0.2, "M_Plastic_Black")
    out = [("DOUT", "digital", V5), ("CS_OUT", "digital", V5, "CS out"), ("CLK_OUT", "digital", V5, "CLK out")]
    contacts = header_down_y(b.mb, w / 2 - 1.8, [0.0, -PITCH, -2 * PITCH])
    pins(b.col, b.root, [o[0] for o in out], contacts)
    for i in range(8):
        cx = -26.3 + i * 7.5 + (0.1 if i > 3 else 0.0)
        _digit(b.col, b.root, f"d{i}", cx - 0.5, 0.0, b.top + 7.205, 9.1, "#ff2a1a", i)
    root, m = b.done(category="displays", name="7-segment 8 digits with MAX7219",
                     description="Eight red digits over three wires. Digit 0 is on the right. Join DOUT to DIN of the next one for more.",
                     limits=["The decoder for digits (BCD) is simulated too. Brightness has 16 steps."], properties={"digits": 8, "color": "red"},
                     connectivity={"kind": "groups", "groups": [["CS", "CS_OUT"], ["CLK", "CLK_OUT"]]})
    m["pins"] += pin_meta(out)
    return root, m


def build_rgb_module(part_id="rgb_led_module", tex_dir=None):
    """RGB LED on a board (KY-016 kind), 19 x 15 mm, resistors already on it."""
    spec = [("R", "pwm", V5), ("G", "pwm", V5), ("B", "pwm", V5), ("GND", "gnd", 0)]
    b = Breakout(part_id, 19.0, 15.0, spec, "M_PCB_Black", tex_dir, title="RGB", title_at=(-1.4, 6.4), title_size=1.0, cls="display")
    x, z = 4.4, b.top
    for i in range(3):
        b.mb.box_z0(-1.4, 2.6 - i * 2.4, z, 1.8, 1.1, 0.55, "M_Plastic_Black")
    b.mb.cylinder((x, 0, z + 1.6), 2.9, 1.0, "M_LED_Diffused", segments=24)
    b.mb.cylinder((x, 0, z + 5.0), 2.5, 6.0, "M_LED_Diffused", segments=24, caps=False)
    b.mb.hemisphere((x, 0, z + 8.0), 2.5, "M_LED_Diffused", u=24, v=6)
    for ch, dx, lit in (("r", -0.45, "#ff2a1a"), ("g", 0.0, "#2aff4a"), ("b", 0.45, "#2a6aff")):
        emit_material(ch, lit)
        die = MeshBuilder(f"light_{ch}")
        die.box((x + dx, 0, z + 4.0), (0.35, 0.35, 0.25), f"M_Emit_{ch}")
        die.build(b.col, b.root, channel=ch)
    return b.done(category="lights", name="RGB LED module",
                  description="A red, green and blue lamp in one, with its resistors on the board. HIGH or PWM on R, G and B mixes the colour.",
                  limits=["Its colours are mixed from the current through each part of the lamp, so one that has less power looks dimmer."],
                  properties={"common": "cathode", "resistance": 150, "forward_voltage": {"r": 2.0, "g": 3.0, "b": 3.0}})
