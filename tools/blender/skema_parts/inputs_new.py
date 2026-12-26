"""Inputs added in 0.4.0: joystick, rotary encoder, tilt, reed and limit switches, slide potentiometer."""
from .breakout import Breakout, press, slider, spot
from .common import PITCH, MeshBuilder, make_pin, make_root, part_collection
from .materials import textured
from .module import LEG_BELOW, passives
from .texture2d import Layout


def build_joystick(part_id="joystick_ky023", tex_dir=None):
    spec = [("GND", "gnd", 0), ("VCC", "power", 5, "+5V"), ("VRX", "analog", 5), ("VRY", "analog", 5),
            ("SW", "digital", 5)]
    w, d = 34.0, 26.0
    b = Breakout(part_id, w, d, spec, "M_PCB_Black", tex_dir, title="JOYSTICK", title_at=(4.0, 11.6),
                 cls="input", holes=[(sx * (w / 2 - 2.6), sy * (d / 2 - 2.6), 1.6) for sx in (-1, 1) for sy in (-1, 1)])
    x, z = 4.0, b.top
    b.mb.box_z0(x, 0, z, 16.0, 16.0, 9.0, "M_Metal_Steel")
    b.mb.box_z0(x, 9.6, z, 9.6, 3.4, 9.5, "M_Plastic_Blue")
    b.mb.box_z0(x + 9.6, 0, z, 3.4, 9.6, 9.5, "M_Plastic_Blue")
    b.mb.box_z0(x, -9.6, z, 6.0, 3.0, 4.6, "M_Plastic_Black")
    b.mb.cylinder((x, 0, z + 9.6), 6.8, 1.6, "M_Plastic_Black", segments=32, radius2=5.4)
    stick = MeshBuilder("anim_stick")
    stick.cylinder((x, 0, z + 14.0), 2.2, 10.0, "M_Plastic_Black", segments=16)
    stick.cylinder((x, 0, z + 18.0), 8.0, 3.0, "M_Rubber", segments=36, radius2=10.0)
    stick.cylinder((x, 0, z + 20.4), 10.0, 1.8, "M_Rubber", segments=36, radius2=9.0)
    stick.cylinder((x, 0, z + 21.32), 6.4, 0.08, "M_Plastic_Black", segments=32, smooth=False)
    stick.build(b.col, b.root, origin_mm=(x, 0, z + 6.0), skema_anim="rotate", axis="xy", min=-22.0, max=22.0)
    top = spot(x, 0, z + 21.4, 18)
    return b.done(category="input", name="Joystick KY-023",
                  description="A thumb stick: VRX and VRY give its position as voltages, pressing it joins SW to GND.",
                  limits=["Move it with its two controls. Both axes rest at half of the supply."],
                  properties={},
                  controls=[slider("x", "Left and right", -100, 100, 0, "%", spring=True),
                            slider("y", "Up and down", -100, 100, 0, "%", spring=True),
                            press("press", "Press the stick", ["SW", "GND"], at=top)])


def build_encoder(part_id="encoder_ky040", tex_dir=None):
    spec = [("GND", "gnd", 0), ("VCC", "power", 5, "+"), ("SW", "digital", 5), ("DT", "digital", 5),
            ("CLK", "digital", 5)]
    w, d = 26.0, 19.0
    b = Breakout(part_id, w, d, spec, "M_PCB_Black", tex_dir, title="", cls="input",
                 holes=[(w / 2 - 2.4, d / 2 - 2.4, 1.5), (w / 2 - 2.4, -d / 2 + 2.4, 1.5)])
    x, z = 3.0, b.top
    b.mb.box_z0(x, 0, z, 11.7, 12.0, 6.5, "M_Metal_Steel")
    b.mb.cylinder((x, 0, z + 8.5), 3.45, 4.0, "M_Metal_Steel", segments=24)
    b.mb.cylinder((x, 0, z + 7.6), 5.4, 1.2, "M_Metal_Tin", segments=6, smooth=False)
    passives(b.mb, [(-5.6, 7.0), (-5.6, -7.0), (-2.6, 7.6)], b.top)
    knob = MeshBuilder("ctrl_knob")
    knob.cylinder((x, 0, z + 16.0), 6.6, 11.0, "M_Plastic_Black", segments=30, radius2=6.0)
    knob.cylinder((x, 0, z + 21.54), 5.2, 0.08, "M_Plastic_Grey", segments=30, smooth=False)
    knob.box((x, 4.0, z + 21.6), (0.9, 3.2, 0.1), "M_Plastic_White")
    knob.build(b.col, b.root, origin_mm=(x, 0, z + 10.5), skema_ctrl="rotate", axis="z", min=0.0, max=360.0, detents=20)
    top = z + 21.6
    return b.done(category="input", name="Rotary encoder KY-040",
                  description="A knob that turns forever, 20 clicks a turn. CLK and DT tell the direction, pressing it joins SW to GND.",
                  limits=["Turn it with its two buttons: hold one to keep turning. The contacts do not bounce."],
                  properties={"steps_per_turn": 20},
                  controls=[press("left", "Turn left", at=spot(x - 4.0, 0, top, 5)),
                            press("right", "Turn right", at=spot(x + 4.0, 0, top, 5)),
                            press("press", "Press the knob", ["SW", "GND"], at=spot(x, 0, top, 3))])


def _legs(col, root, pts, z_top, size=0.5):
    legs = MeshBuilder("legs")
    for pid, x, y in pts:
        legs.box_z0(x, y, -LEG_BELOW, size, size, LEG_BELOW + z_top, "M_Metal_Tin")
        make_pin(pid, root, col, (x, y, -LEG_BELOW), direction="down")
    legs.build(col, root)


def _two(a="1", b="2"):
    return [{"id": a, "label": a, "type": "passive"}, {"id": b, "label": b, "type": "passive"}]


def build_tilt(part_id="tilt_sw520d", tex_dir=None):
    """SW-520D: a metal can of 5.2 x 11.5 mm with rolling balls, standing on two legs."""
    col = part_collection(part_id)
    root = make_root(part_id, col, skema_class="input")
    mb = MeshBuilder("body")
    mb.cylinder((0, 0, 1.4 + 5.5), 2.6, 11.0, "M_Metal_Brass", segments=28)
    mb.cylinder((0, 0, 1.0), 2.45, 0.9, "M_Plastic_Black", segments=28)
    mb.cylinder((0, 0, 12.5), 2.0, 0.3, "M_Metal_Brass", segments=28)
    mb.build(col, root)
    _legs(col, root, [("1", -PITCH / 2, 0), ("2", PITCH / 2, 0)], 1.0)
    return root, dict(category="input", name="Tilt switch SW-520D", budget="passive", fidelity="behavioural", pins=_two(),
                      description="Two balls in a can: its pins are joined while it stands upright and open when it tips over.",
                      limits=["Tip it with its switch, or turn the part itself. The balls do not rattle."],
                      properties={"tilt_deg": 45},
                      controls=[press("tilted", "Tipped over", kind="switch", at=spot(0, 0, 12.6, 6))])


def build_reed(part_id="reed_switch", tex_dir=None):
    """A 14 mm glass tube with two thin contacts, leads bent down 8 holes apart."""
    col = part_collection(part_id)
    root = make_root(part_id, col, skema_class="input")
    z = 2.0
    mb = MeshBuilder("body")
    mb.cylinder((0, 0, z), 1.1, 14.0, "M_LED_Clear", segments=20, rot_deg=(0, 90, 0))
    mb.box((-3.4, 0, z + 0.2), (7.4, 0.9, 0.18), "M_Metal_Steel")
    mb.box((3.4, 0, z - 0.2), (7.4, 0.9, 0.18), "M_Metal_Steel")
    half = 4 * PITCH
    for s in (-1, 1):
        mb.cylinder((s * (7.0 + half) / 2, 0, z), 0.3, half - 7.0 + 0.4, "M_Metal_Tin", segments=6, rot_deg=(0, 90, 0))
    mb.build(col, root)
    _legs(col, root, [("1", -half, 0), ("2", half, 0)], z + 0.2)
    return root, dict(category="input", name="Reed switch", budget="passive", fidelity="behavioural", pins=_two(),
                      description="Two contacts in a glass tube that close when a magnet comes near, for doors and windows.",
                      limits=["It closes with its Magnet control, or in a magnetic field of the room above the set level."],
                      properties={"closes_at_mt": 2},
                      controls=[press("magnet", "Magnet near it", kind="switch", at=spot(0, 0, z + 1.1, 14))])


def build_limit(part_id="limit_switch", tex_dir=None):
    """Micro switch with a lever, 20 x 6.4 x 10.3 mm. Legs 5.08 mm apart: COM, NO, NC."""
    col = part_collection(part_id)
    root = make_root(part_id, col, skema_class="input")
    mb = MeshBuilder("body")
    mb.box_z0(0, 0, 0.6, 20.0, 6.4, 10.0, "M_Plastic_Black")
    for sx in (-1, 1):
        mb.cylinder((sx * 4.75, -3.21, 3.4), 1.25, 0.1, "M_Hole", segments=16, rot_deg=(90, 0, 0), smooth=False)
        mb.cylinder((sx * 4.75, 3.21, 3.4), 1.25, 0.1, "M_Hole", segments=16, rot_deg=(90, 0, 0), smooth=False)
    mb.box_z0(-1.0, 0, 10.6, 2.0, 1.6, 0.7, "M_Plastic_Red")
    mb.build(col, root)
    lever = MeshBuilder("anim_lever")
    lever.box((0.5, 0, 12.7), (19.0, 4.0, 0.35), "M_Metal_Steel", rot_deg=(0, -9, 0))
    lever.box((-8.6, 0, 11.0), (0.6, 4.0, 1.4), "M_Metal_Steel")
    lever.build(col, root, origin_mm=(-8.6, 0, 11.0), skema_anim="rotate", axis="y", min=0.0, max=9.0)
    pts = [("COM", -2 * PITCH, 0), ("NO", 0.0, 0), ("NC", 2 * PITCH, 0)]
    _legs(col, root, pts, 0.8, size=0.7)
    return root, dict(category="input", name="Limit switch with lever", budget="passive", fidelity="behavioural",
                      pins=[{"id": p[0], "label": p[0], "type": "passive"} for p in pts],
                      description="A click switch that a moving machine presses at the end of its way. COM joins NO while pressed, else NC.",
                      limits=["Press its lever by hand. Moving parts of the scene do not press it."],
                      properties={},
                      controls=[press("lever", "Press the lever", ["COM", "NO"], at=spot(3.0, 0, 13.4, 12))])


def build_slide_pot(part_id="pot_slide_10k", tex_dir=None):
    """Slide potentiometer: 45 mm long, 30 mm of travel. Legs in one row, 1 - wiper - 3."""
    col = part_collection(part_id)
    root = make_root(part_id, col, skema_class="input")
    L, W, H = 45.0, 9.0, 7.0
    lay = Layout((-L / 2, -W / 2, L / 2, W / 2), background="#2a2d33")
    lay.rect(0, 0, 33.0, 1.6, "#0c0d0f")
    for i in range(11):
        x = -15.0 + i * 3.0
        lay.line(x, 2.0, x, 3.4 if i % 5 == 0 else 2.8, 0.25, "#e8e8e4")
    for x, s in ((-15.0, "0"), (0.0, "5"), (15.0, "10")):
        lay.text(x, -2.9, s, 1.6, "#e8e8e4")
    textured(f"M_{part_id}_Top", lay.render(f"{tex_dir}/{part_id}_top.png", 256), 0.0, 0.45)
    mb = MeshBuilder("body")
    mb.box_z0(0, 0, 0.4, L, W, H, "M_Metal_Steel")
    mb.decal((0, 0, 0.4 + H + 0.01), (L, W), f"M_{part_id}_Top", facing="+z")
    mb.build(col, root)
    s = MeshBuilder("ctrl_slider")
    s.box_z0(0, 0, 0.4 + H, 3.0, 1.4, 5.0, "M_Metal_Steel")
    s.box_z0(0, 0, 0.4 + H + 4.0, 6.0, 7.6, 6.0, "M_Plastic_Black")
    s.box_z0(0, 0, 0.4 + H + 10.0, 0.7, 7.0, 0.1, "M_Plastic_White")
    s.build(col, root, origin_mm=(0, 0, 0.4 + H), skema_ctrl="slide", axis="x", min=-15.0, max=15.0)
    pts = [("1", -7 * PITCH, 0), ("wiper", -6 * PITCH, 0), ("3", 7 * PITCH, 0)]
    _legs(col, root, pts, 0.6, size=0.7)
    return root, dict(category="input", name="Slide potentiometer 10 kΩ", budget="passive", fidelity="logic-level",
                      pins=[{"id": p, "label": "W" if p == "wiper" else p, "type": "passive"} for p, _x, _y in pts],
                      description="A slider that gives a voltage between its two ends, like on a mixing desk. Read it with `analogRead`.",
                      limits=["It moves evenly from end to end, and its resistance does not load the circuit."],
                      properties={"resistance": 10000, "taper": "linear", "angle_deg": 135})
