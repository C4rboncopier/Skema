"""Outputs added in 0.4.0: 20x4 LCD, MAX7219 matrix, LED bar, traffic light, laser, NeoPixel matrix and
12-pixel ring, stepper motor with its ULN2003 board, vibration motor, metal-gear servo, 2-way relay."""
import math

from .actuators import _cable, _female_housing
from .breakout import Breakout, tint
from .common import PITCH, MeshBuilder, make_pin, make_root, part_collection
from .displays import _annulus, _pixel, _pixel_meta
from .materials import emit_material, textured
from .module import (LEG_BELOW, SPACER, T, Silk, chip, header_down_y, header_up, header_xs, passives, pcb, pin_meta, pins,
                     screw_terminal, side_pin, smd_led, wire_leads)
from .texture2d import Layout, label_texture


def build_lcd2004(part_id="lcd_2004_i2c", tex_dir=None):
    """20x4 character LCD, 98 x 60 mm, with the I2C backpack behind it; 4 pins point -X."""
    col = part_collection(part_id)
    root = make_root(part_id, col, skema_class="display")
    w, d = 98.0, 60.0
    bp, stand = 5.0, 8.5
    z0 = bp + T + stand
    silk = Silk(w, d, "M_PCB_Green")
    for sx in (-1, 1):
        for sy in (-1, 1):
            silk.hole(sx * (w / 2 - 2.5), sy * (d / 2 - 2.5), 1.5)
    hy = d / 2 - 2.6
    xs = [-w / 2 + 10.0 + i * PITCH for i in range(16)]
    for x in xs:
        silk.pad(x, hy)
    silk.text(xs[0], hy - 2.0, "1", 0.9)
    silk.text(xs[-1], hy - 2.0, "16", 0.9)
    top = pcb(col, root, part_id, w, d, silk, tex_dir, z0=z0)
    mb = MeshBuilder("frame")
    mb.box_z0(0, -1.0, top, 96.8, 39.5, 7.0, "M_Metal_Steel")
    mb.box_z0(0, -1.0, top + 7.0, 80.0, 29.0, 0.3, "M_Plastic_Black")
    bx, by = (xs[0] + xs[-1]) / 2, hy - 8.0
    mb.box_z0(bx, by, bp, 41.5, 19.0, T, "M_PCB_Black")
    mb.box_z0(bx, hy, bp + T, 16 * PITCH, PITCH, stand, "M_Plastic_Black")
    mb.box_z0(bx - 2.0, by - 2.0, bp - 1.5, 10.0, 7.5, 1.5, "M_Chip")
    mb.box_z0(bx + 12.0, by - 1.0, 0.0, 9.5, 9.5, bp, "M_Plastic_Blue")
    mb.box_z0(-w / 2 + 6.0, -d / 2 + 6.0, 0.0, 6.0, 6.0, z0, "M_Plastic_Black")  # rests level
    mb.box_z0(w / 2 - 6.0, -d / 2 + 6.0, 0.0, 6.0, 6.0, z0, "M_Plastic_Black")
    hx, zc = bx - 20.75, bp + T / 2
    contacts = []
    mb.box((hx - 1.25, by, zc), (2.5, 4 * PITCH, PITCH), "M_Plastic_Black")
    for i in range(4):
        y = by + (1.5 - i) * PITCH
        mb.box((hx - 4.0, y, zc), (9.0, 0.64, 0.64), "M_Metal_Gold")
        contacts.append((hx - 8.5, y, zc))
    mb.build(col, root)
    scr = MeshBuilder("screen")
    scr.decal((0, -1.0, top + 7.32), (76.0, 25.2), "M_Screen", facing="+z")
    scr.build(col, root, resolution="20x4", kind="char_lcd", controller="hd44780", char_px="5x8",
              backlight="#3a7bd5", text_color="#e8f0ff")
    for pid, c in zip(("GND", "VCC", "SDA", "SCL"), contacts):
        side_pin(col, root, pid, c, "-x")
    return root, dict(category="displays", name="LCD 20x4 with I2C backpack", budget="module", fidelity="behavioural",
                      pins=pin_meta([("GND", "gnd", 0), ("VCC", "power", 5), ("SDA", "i2c", 5), ("SCL", "i2c", 5)]),
                      description="Shows four lines of 20 characters with only two data wires (I2C, PCF8574).",
                      limits=["The characters are the built-in Latin set and your own eight."],
                      properties={"cols": 20, "rows": 4, "i2c_address": "0x27", "backlight": "blue", "contrast": 50})


def build_max7219(part_id="max7219_8x8", tex_dir=None):
    """8x8 LED matrix module: 32 x 32 mm block of 3 mm dots on a 50 x 32 mm board, 5 pins in, 5 out."""
    spec = [("VCC", "power", 5), ("GND", "gnd", 0), ("DIN", "digital", 5), ("CS", "digital", 5), ("CLK", "digital", 5)]
    w, d = 50.0, 32.0
    b = Breakout(part_id, w, d, spec, "M_PCB_Blue", tex_dir, title="", cls="display", label_size=0.9)
    cx = 5.6
    b.mb.box_z0(cx, 0, b.top + 3.0, 32.0, 32.0, 6.0, "M_Plastic_White")
    b.mb.box_z0(cx, 0, b.top + 9.0, 32.0, 32.0, 0.25, "M_Plastic_Black")
    b.mb.box_z0(cx, 0, b.top, 24.0, 8.0, 3.0, "M_Chip")
    z = b.top + 9.26
    lay = Layout((0, 0, 32, 32), background="#1b1b1e")
    for r in range(8):
        for c in range(8):
            lay.disc(2 + c * 4, 2 + r * 4, 1.5, "#4a2a28")
    textured(f"M_{part_id}_Dots", lay.render(f"{tex_dir}/{part_id}_dots.png", 512), 0.0, 0.5)
    scr = MeshBuilder("screen")
    scr.decal((cx, 0, z), (32.0, 32.0), f"M_{part_id}_Dots", facing="+z")
    scr.build(b.col, b.root, resolution="8x8", kind="led_matrix", controller="max7219")
    out = [("DOUT", "digital", 5), ("CS_OUT", "digital", 5, "CS out"), ("CLK_OUT", "digital", 5, "CLK out")]
    ys = [0.0, -PITCH, -2 * PITCH]
    contacts = header_down_y(b.mb, w / 2 - 1.8, ys)
    pins(b.col, b.root, [o[0] for o in out], contacts)
    root, m = b.done(category="displays", name="LED matrix 8x8 with MAX7219",
                     description="64 red dots driven over three wires. Join DOUT of one to DIN of the next for a longer sign.",
                     limits=["The decoder for digits (BCD) is simulated too. Brightness has 16 steps."],
                     properties={"color": "red"})
    m["pins"] += pin_meta(out)
    return root, m


def build_led_bar(part_id="led_bar_10", tex_dir=None):
    """Ten LEDs in a DIP-20 block, 25.4 x 10.1 x 8 mm. Anodes 1..10 at the front, cathodes 20..11 behind."""
    col = part_collection(part_id)
    root = make_root(part_id, col, skema_class="display")
    w, d, h = 25.4, 10.1, 8.0
    mb = MeshBuilder("body")
    mb.box_z0(0, 0, 0.3, w, d, h - 0.3, "M_Plastic_White")
    mb.box_z0(0, 0, h, w, d, 0.2, "M_Plastic_Black")
    xs = header_xs(10)
    contacts = {}
    for i, x in enumerate(xs):
        for y, pid in ((-1.5 * PITCH, f"A{i + 1}"), (1.5 * PITCH, f"K{i + 1}")):
            mb.box_z0(x, y, -LEG_BELOW, 0.5, 0.3, LEG_BELOW + 0.6, "M_Metal_Tin")
            contacts[pid] = (x, y, -LEG_BELOW)
    mb.build(col, root)
    for i, x in enumerate(xs):
        tint(emit_material(f"bar{i + 1}", "#ff3020"), "#8a3a34")
        m = MeshBuilder(f"light_bar{i + 1}")
        m.box_z0(x, 0, h + 0.2, 1.5, 5.6, 0.06, f"M_Emit_bar{i + 1}")
        m.build(col, root, channel="single", index=i)
    ids = [f"A{i}" for i in range(1, 11)] + [f"K{i}" for i in range(1, 11)]
    for pid in ids:
        make_pin(pid, root, col, contacts[pid], direction="down")
    return root, dict(category="displays", name="LED bar with 10 segments", budget="module", fidelity="logic-level",
                      pins=[{"id": p, "label": p, "type": "passive"} for p in ids],
                      description="Ten LEDs in one block for a level meter. The front row is the plus side, the back row the minus side.",
                      limits=["Each segment needs its own resistor, like any LED."],
                      properties={"forward_voltage": 2.0, "max_current_ma": 20})


def build_traffic_light(part_id="traffic_light", tex_dir=None):
    spec = [("GND", "gnd", 0), ("R", "digital", 5), ("Y", "digital", 5), ("G", "digital", 5)]
    w, d = 56.0, 21.0
    b = Breakout(part_id, w, d, spec, "M_PCB_Black", tex_dir, title="", cls="light",
                 holes=[(w / 2 - 2.6, d / 2 - 2.6, 1.4), (w / 2 - 2.6, -d / 2 + 2.6, 1.4)])
    for name, x, lit, mat in (("red", -11.0, "#ff2a1a", "M_Plastic_Red"), ("yellow", 3.0, "#ffc21a", "M_Plastic_Yellow"),
                              ("green", 17.0, "#2aff5a", "M_PCB_Green")):
        z = b.top
        b.mb.cylinder((x, 0, z + 0.6), 4.8, 1.2, mat, segments=28)
        tint(emit_material(name, lit), {"red": "#8c1f1a", "yellow": "#a37412", "green": "#1c7a3a"}[name])
        m = MeshBuilder(f"light_{name}")
        m.cylinder((x, 0, z + 3.7), 4.0, 5.0, f"M_Emit_{name}", segments=28, caps=False)
        m.hemisphere((x, 0, z + 6.2), 4.0, f"M_Emit_{name}", u=28, v=7)
        m.build(b.col, b.root, channel="single")
    passives(b.mb, [(-18.0, 6.0), (-18.0, 0.0), (-18.0, -6.0)], b.top)
    return b.done(category="lights", name="Traffic light module",
                  description="A red, a yellow and a green lamp with their resistors on one board. HIGH turns a lamp on.",
                  limits=["The resistors are built in, so the lamps never burn out at 5 V."], properties={})


def build_laser(part_id="laser_ky008", tex_dir=None):
    spec = [("GND", "gnd", 0, "-"), ("NC", "nc", 0, "NC"), ("SIG", "digital", 5, "S")]
    b = Breakout(part_id, 18.5, 15.0, spec, "M_PCB_Black", tex_dir, title="LASER", title_at=(1.0, 6.2), cls="light",
                 holes=[(0.0, -5.2, 1.4)])
    x, z = 6.5, b.top + 3.2
    b.mb.cylinder((x, 0, z), 3.0, 10.0, "M_Metal_Brass", segments=28, rot_deg=(0, 90, 0))
    b.mb.cylinder((x + 5.02, 0, z), 1.6, 0.06, "M_Hole", segments=20, rot_deg=(0, 90, 0), smooth=False)
    passives(b.mb, [(-2.4, 3.8)], b.top)
    emit_material("beam", "#ff1a1a")
    m = MeshBuilder("light_beam")
    m.cylinder((x + 5.1, 0, z), 1.0, 0.1, "M_Emit_beam", segments=16, rot_deg=(0, 90, 0), smooth=False)
    m.build(b.col, b.root, channel="single")
    return b.done(category="lights", name="Laser module KY-008",
                  description="A red laser dot, switched on by a HIGH on S. Good for a light barrier together with an LDR.",
                  limits=["It lights up, but its beam does not reach other parts of the scene.",
                          "On real hardware never look into the beam."], properties={})


def build_neopixel_matrix(part_id="neopixel_matrix_8x8", tex_dir=None):
    """8 x 8 WS2812B, 65 x 65 mm. Row by row from the top left; pads on the back like the ring."""
    col = part_collection(part_id)
    root = make_root(part_id, col, skema_class="light")
    s, pitch = 65.0, 8.0
    mb = MeshBuilder("board")
    mb.box_z0(0, 0, 0, s, s, T, "M_PCB_Black")
    for r in range(8):
        for c in range(8):
            _pixel(col, root, mb, r * 8 + c, (c - 3.5) * pitch, (3.5 - r) * pitch, T)
    ids = ["VCC", "DIN", "DOUT", "GND"]
    pads = [((i - 1.5) * 3 * PITCH, -s / 2 + 2.0, -0.05) for i in range(4)]
    for p in pads:
        mb.box_z0(p[0], p[1], -0.05, 2.4, 2.4, 0.05, "M_Metal_Gold")
    mb.build(col, root)
    for pid, p in zip(ids, pads):
        make_pin(pid, root, col, p, direction="down")
    return root, dict(category="lights", name="NeoPixel matrix 8x8 (64 x WS2812B)", budget="small_board",
                      pins=_pixel_meta(ids), fidelity="behavioural", properties={"pixels": 64, "order": "GRB"},
                      description="64 colour LEDs in a square on one data wire. The first is at the top left, row by row.",
                      limits=["At full white a real one draws over 3 A: use a strong 5 V supply."])


def build_neopixel_ring12(part_id="neopixel_ring_12", tex_dir=None):
    col = part_collection(part_id)
    root = make_root(part_id, col, skema_class="light")
    n, r_in, r_out = 12, 11.65, 18.4
    mb = MeshBuilder("ring")
    _annulus(mb, r_in, r_out, 0.0, T, "M_PCB_Black", seg=64)
    rm = (r_in + r_out) / 2
    for i in range(n):
        a = math.radians(90 - i * 360 / n)
        _pixel(col, root, mb, i, rm * math.cos(a), rm * math.sin(a), T)
    ids = ["VCC", "DIN", "DOUT", "GND"]
    for j, pid in enumerate(ids):
        a = math.radians(-90 + (j - 1.5) * 16)
        x, y = rm * math.cos(a), rm * math.sin(a)
        mb.box_z0(x, y, -0.05, 2.2, 2.2, 0.05, "M_Metal_Gold")
        make_pin(pid, root, col, (x, y, -0.05), direction="down")
    mb.build(col, root)
    return root, dict(category="lights", name="NeoPixel ring 12 x WS2812B", budget="module", pins=_pixel_meta(ids),
                      fidelity="behavioural", properties={"pixels": n, "order": "GRB"},
                      description="12 colour LEDs in a circle on one data wire, for clocks and lamps.",
                      limits=["Each LED is set by the data it gets; the current it draws is not limited."])


COILS = ("M_Plastic_Blue", "M_Plastic_Red", "M_Plastic_Yellow", "M_Wire_Orange", "M_Wire_Red")


def build_vibration_motor(part_id="motor_vibration", tex_dir=None):
    col = part_collection(part_id)
    root = make_root(part_id, col, skema_class="actuator")
    mb = MeshBuilder("body")
    mb.cylinder((0, 0, 1.35), 5.0, 2.7, "M_Metal_Steel", segments=32)
    mb.cylinder((0, 0, 2.72), 3.6, 0.05, "M_Metal_Tin", segments=32, smooth=False)
    tips = wire_leads(mb, -4.6, 0, 0.8, 24.0, gap=1.8)
    mb.build(col, root)
    for pid, c in zip(("positive", "negative"), tips):
        side_pin(col, root, pid, c, "-x")
    rotor = MeshBuilder("anim_shake")
    rotor.cylinder((0, 0, 2.8), 3.0, 0.1, "M_Plastic_Grey", segments=24, smooth=False)
    rotor.build(col, root, origin_mm=(0, 0, 2.7), skema_anim="rotate", axis="z")
    return root, dict(category="actuators", name="Vibration motor", budget="module", fidelity="behavioural",
                      pins=pin_meta([("positive", "power", 3, "+ (red)"), ("negative", "gnd", 0, "- (black)")]),
                      description="The buzz of a phone: a tiny motor with an off-centre weight. Drive it with a transistor.",
                      limits=["It shows that it runs and how fast, but does not shake the parts next to it."],
                      properties={"rated_voltage": 3, "min_run_v": 2, "current_a": 0.08})


def build_servo_mg996r(part_id="servo_mg996r", tex_dir=None):
    """Standard-size metal gear servo, 40.7 x 19.7 x 42.9 mm."""
    col = part_collection(part_id)
    root = make_root(part_id, col, skema_class="actuator")
    bw, bd, bh = 40.7, 19.7, 37.0
    mb = MeshBuilder("body")
    mb.box_z0(0, 0, 0, bw, bd, bh, "M_Plastic_Black")
    mb.box_z0(0, 0, 27.0, 54.0, bd, 2.6, "M_Plastic_Black")
    for sx in (-1, 1):
        for sy in (-1, 1):
            mb.cylinder((sx * 24.7, sy * 5.0, 28.3), 2.2, 2.7, "M_Hole", segments=14, smooth=False)
    ox = bw / 2 - 10.0
    mb.cylinder((ox, 0, bh + 1.0), 7.0, 2.0, "M_Plastic_Black", segments=28)
    mb.cylinder((ox, 0, bh + 3.6), 2.95, 3.4, "M_Metal_Brass", segments=20)
    img = label_texture(f"{part_id}_label", 30.0, 12.0, ["METAL GEAR", "SERVO"], tex_dir, bg="#141518", fg="#f0c040", px=256)
    textured(f"M_{part_id}_Label", img, 0.0, 0.4)
    mb.decal((0, -bd / 2 - 0.01, 13.0), (30.0, 12.0), f"M_{part_id}_Label", facing="-y")
    _cable(mb, -bw / 2, 0, 3.0, -bw / 2 - 60.0, ["M_Wire_Brown", "M_Wire_Red", "M_Wire_Orange"], pitch=1.3)
    contacts = _female_housing(mb, -bw / 2 - 74.0, 0, 3.0, 3)
    mb.build(col, root)
    hz = bh + 4.4
    horn = MeshBuilder("anim_horn")
    horn.cylinder((ox, 0, hz + 1.0), 4.6, 2.2, "M_Plastic_Black", segments=20)
    horn.box((ox, 0, hz + 1.2), (38.0, 7.0, 1.8), "M_Plastic_Black")
    for i in (-3, -2, 2, 3):
        horn.cylinder((ox + i * 5.0, 0, hz + 2.12), 0.8, 0.05, "M_Metal_Tin", segments=10, smooth=False)
    horn.build(col, root, origin_mm=(ox, 0, hz), skema_anim="rotate", axis="z", min=0.0, max=180.0)
    for pid, c in zip(("GND", "VCC", "SIG"), contacts):
        side_pin(col, root, pid, c, "-x")
    return root, dict(category="actuators", name="Servo MG996R (metal gear)", budget="module", fidelity="behavioural",
                      pins=[{"id": "GND", "label": "GND (brown)", "type": "gnd", "voltage": 0},
                            {"id": "VCC", "label": "VCC (red)", "type": "power", "voltage": 5},
                            {"id": "SIG", "label": "SIG (orange)", "type": "digital", "voltage": 5}],
                      description="A strong servo for robot arms and doors. It turns to the angle you give it, 0° to 180°.",
                      limits=["Load and stall current are not simulated. A real one needs its own 5 V to 6 V supply."],
                      properties={"min_pulse_us": 500, "max_pulse_us": 2500, "range_deg": 180, "speed_s_per_60deg": 0.17})
