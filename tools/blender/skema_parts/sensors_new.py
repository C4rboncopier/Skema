"""Sensors added in 0.4.0: bare parts (LM35, TMP36, DS18B20, A3144 are in to_package.py; the NTC
thermistor is here) and breakout modules. Sizes follow the common boards of each kind; no logos.
"""
import math

from .breakout import Breakout, press, sense, slider, spot
from .common import PITCH, MeshBuilder, make_pin, make_root, part_collection
from .materials import emit_material, textured
from .module import SPACER, T, chip, passives, smd_led, trimmer, wire_leads, side_pin, pin_meta
from .sensors import _lm393_module, _module_pin_meta
from .sensors_more import _build_mq
from .texture2d import Layout, label_texture

V33 = 3.3
V5 = 5  # the modules have their own regulator and level shifters


def _i2c(vcc="VCC", extra=(), order=("SCL", "SDA")):
    return [(vcc, "power", V5), ("GND", "gnd", 0)] + [(p, "i2c", V5) for p in order] + list(extra)


def build_thermistor(part_id="thermistor_ntc", tex_dir=None):
    """10 k NTC: a dipped bead disc of 5 mm on two legs, 2.54 mm apart."""
    col = part_collection(part_id)
    root = make_root(part_id, col, skema_class="passive")
    r, t, z0 = 2.5, 2.4, 3.2
    img = label_texture(f"{part_id}_label", 3.0, 2.0, ["103"], tex_dir, bg="#23262b", fg="#e4e4e0", px=128)
    textured(f"M_{part_id}_Label", img, 0.0, 0.5)
    body = MeshBuilder("body")
    body.cylinder((0, 0, z0 + r), r, t, "M_Plastic_Black", segments=24, rot_deg=(90, 0, 0))
    body.cylinder((0, 0, z0 + 0.2), 1.5, 1.2, "M_Plastic_Black", segments=12, radius2=0.9)
    body.decal((0, -t / 2 - 0.01, z0 + r), (2.8, 1.9), f"M_{part_id}_Label", facing="-y")
    body.build(col, root)
    legs = MeshBuilder("legs")
    for i, s in enumerate((-1, 1)):
        legs.cylinder((s * PITCH / 2, 0, (z0 + 0.4 - 6.0) / 2), 0.25, 6.4 + z0, "M_Metal_Tin", segments=6)
        make_pin(str(i + 1), root, col, (s * PITCH / 2, 0, -6.0), direction="down")
    legs.build(col, root)
    return root, dict(
        category="sensors", name="Thermistor NTC 10 kΩ", budget="passive", fidelity="behavioural",
        pins=[{"id": "1", "label": "1", "type": "passive"}, {"id": "2", "label": "2", "type": "passive"}],
        description="A resistor that drops as it gets warmer: 10 kΩ at 25 °C. Use it with a 10 kΩ resistor as a divider.",
        limits=["It follows the B equation (B = 3950) and does not warm itself."],
        properties={"r25_ohm": 10000, "beta": 3950})


def _bosch(part_id, chip_size, mask, title, tex_dir):
    b = Breakout(part_id, 15.0, 11.6, _i2c(), mask, tex_dir, title=title, title_at=(2.6, 4.6), title_size=1.0,
                 label_size=0.85)
    x, y = 4.0, -0.6
    b.mb.box_z0(x, y, b.top, chip_size[0], chip_size[1], 0.93, "M_Metal_Tin")
    b.mb.cylinder((x - 0.6, y + 0.6, b.top + 0.94), 0.22, 0.03, "M_Hole", segments=10, smooth=False)
    passives(b.mb, [(0.6, 2.4), (0.6, -2.6), (4.0, -4.2)], b.top)
    sense(b.col, b.root, "air", (x, y, b.top + 1.0), kind="air", fov_deg=180.0, range_m=0.0)
    return b


def build_bme280(part_id="bme280", tex_dir=None):
    b = _bosch(part_id, (2.5, 2.5), "M_PCB_Purple", "BME280", tex_dir)
    return b.done(name="Weather sensor BME280",
                  description="Measures temperature, humidity and air pressure over I2C, and so also the height above the sea.",
                  limits=["Only I2C is simulated, not SPI. Filtering and forced-mode timing are simplified."],
                  properties={"i2c_address": "0x76"})


def build_bmp280(part_id="bmp280", tex_dir=None):
    b = _bosch(part_id, (2.0, 2.5), "M_PCB_Blue", "BMP280", tex_dir)
    return b.done(name="Pressure sensor BMP280",
                  description="Measures air pressure and temperature over I2C, and so also the height above the sea.",
                  limits=["Only I2C is simulated, not SPI. Filtering and forced-mode timing are simplified."],
                  properties={"i2c_address": "0x76"})


def build_mpu6050(part_id="mpu6050", tex_dir=None):
    spec = _i2c(extra=[("XDA", "digital", V5), ("XCL", "digital", V5), ("AD0", "digital", V5),
                       ("INT", "digital", V5)])

    def art(silk):
        silk.line(4.2, -5.0, 7.6, -5.0, 0.25, "#f4f4f0")
        silk.line(4.2, -5.0, 4.2, -1.8, 0.25, "#f4f4f0")
        silk.text(8.3, -5.0, "X", 0.9)
        silk.text(4.2, -1.1, "Y", 0.9)

    b = Breakout(part_id, 16.4, 21.2, spec, "M_PCB_Blue", tex_dir, title="6-AXIS", title_at=(3.0, 9.4), title_size=0.9,
                 holes=[(6.2, 8.6, 1.5), (6.2, -8.6, 1.5)], label_size=0.85, decorate=art)
    b.mb.box_z0(2.6, 2.4, b.top, 4.0, 4.0, 0.9, "M_Chip")
    b.mb.cylinder((1.1, 3.9, b.top + 0.91), 0.25, 0.03, "M_Plastic_Grey", segments=10, smooth=False)
    b.mb.box_z0(6.2, 3.8, b.top, 1.6, 2.9, 1.1, "M_Chip")
    passives(b.mb, [(6.2, 0.2), (2.6, 6.0), (-0.6, 6.0), (1.4, -8.0)], b.top)
    smd_led(b.col, b.root, "power", 2.6, -2.0, b.top, "#38e05a")
    return b.done(name="Motion sensor MPU-6050",
                  description="Feels tilt, movement and turning: a 3-axis accelerometer and a 3-axis gyroscope over I2C.",
                  limits=["It reads how the part lies in the scene and the Shake and Turn controls. The motion "
                          "processor (DMP) is not simulated.", "XDA and XCL are not used."],
                  properties={"i2c_address": "0x68"},
                  controls=[slider("pitch", "Tilt forward", -90, 90, 0, "°"), slider("roll", "Tilt sideways", -90, 90, 0, "°"),
                            slider("spin", "Turn speed", -250, 250, 0, "°/s", spring=True),
                            press("shake", "Shake")])


def build_bh1750(part_id="bh1750", tex_dir=None):
    b = Breakout(part_id, 13.9, 18.5, _i2c(extra=[("ADDR", "digital", V5)]), "M_PCB_Blue", tex_dir, title="LIGHT",
                 title_at=(2.4, 7.9), title_size=0.9, holes=[(4.6, -7.0, 1.4)], label_size=0.85)
    b.mb.box_z0(3.6, 1.6, b.top, 3.0, 1.6, 0.8, "M_Plastic_Black")
    b.mb.box_z0(3.6, 1.6, b.top + 0.8, 1.6, 1.0, 0.05, "M_Glass")
    b.mb.box_z0(3.4, -3.0, b.top, 1.6, 2.9, 1.1, "M_Chip")
    passives(b.mb, [(3.6, 4.6), (0.4, 6.4), (0.6, -7.0)], b.top)
    sense(b.col, b.root, "light", (3.6, 1.6, b.top + 0.9), kind="light", fov_deg=120.0, range_m=0.0)
    return b.done(name="Light meter BH1750",
                  description="Measures brightness in lux over I2C, from moonlight to full sun.",
                  limits=["The change of measurement time (MTreg) is simulated; the colour of the light is not."],
                  properties={"i2c_address": "0x23"})


def build_tcs34725(part_id="tcs34725", tex_dir=None):
    spec = [("VCC", "power", 5, "VIN"), ("GND", "gnd", 0), ("SCL", "i2c", 5), ("SDA", "i2c", 5),
            ("INT", "digital", 5), ("LED", "digital", 5)]
    b = Breakout(part_id, 20.5, 20.5, spec, "M_PCB_Black", tex_dir, title="COLOUR", title_at=(3.0, 8.6),
                 holes=[(7.8, 7.8, 1.3), (7.8, -7.8, 1.3)], label_size=0.9)
    b.mb.box_z0(3.4, 0.0, b.top, 2.4, 2.0, 0.65, "M_Glass")
    b.mb.box_z0(3.4, 0.0, b.top + 0.65, 0.8, 0.8, 0.03, "M_Chip")
    for y in (4.2,):
        b.mb.box_z0(3.4, y, b.top, 3.5, 2.8, 1.6, "M_Plastic_White")
    emit_material("flash", "#fff4dc")
    m = MeshBuilder("light_flash")
    m.box_z0(3.4, 4.2, b.top + 1.6, 2.4, 1.9, 0.06, "M_Emit_flash")
    m.build(b.col, b.root, channel="single")
    chip(b.mb, 3.0, -4.6, b.top, 3.0, 2.6, 1.1, 3)
    passives(b.mb, [(7.6, 1.0), (7.6, -1.6), (-1.0, 6.4), (-1.0, -6.4)], b.top)
    sense(b.col, b.root, "colour", (3.4, 0.0, b.top + 0.8), kind="light", fov_deg=60.0, range_m=0.05)
    return b.done(name="Colour sensor TCS34725",
                  description="Reads the red, green, blue and total light of what you hold in front of it, over I2C.",
                  limits=["Choose the colour of the object with the three controls. The interrupt pin stays quiet."],
                  properties={"i2c_address": "0x29"},
                  controls=[slider("red", "Red of the object", 0, 255, 200), slider("green", "Green of the object", 0, 255, 200),
                            slider("blue", "Blue of the object", 0, 255, 200)])


def build_sound(part_id="sound_sensor", tex_dir=None):
    col = part_collection(part_id)
    root = make_root(part_id, col, skema_class="sensor")
    ids = ["VCC", "GND", "DO", "AO"]
    w, d = 34.0, 15.0

    def mic(mb, top):
        x, z = w / 2 - 2.0, top + 5.0
        mb.cylinder((x, 0, z), 4.85, 5.2, "M_Metal_Steel", segments=28, rot_deg=(0, 90, 0))
        mb.cylinder((x + 2.62, 0, z), 3.9, 0.06, "M_Rubber", segments=28, rot_deg=(0, 90, 0), smooth=False)

    top = _lm393_module(col, root, part_id, w, d, ids, tex_dir, "SOUND", mic)
    sense(col, root, "sound", (w / 2 + 1.0, 0, top + 5.0), kind="sound", fov_deg=180.0, range_m=0.0)
    return root, dict(category="sensors", name="Sound sensor with microphone", budget="module", fidelity="behavioural",
                      pins=_module_pin_meta(ids),
                      description="A microphone with a level switch: AO follows the sound, DO goes LOW when it is louder than the set level.",
                      limits=["It hears the sound level of the room and the Clap button, not speech or music."],
                      properties={"threshold": 0.5},
                      controls=[press("clap", "Clap")])


def build_vibration(part_id="vibration_sw420", tex_dir=None):
    col = part_collection(part_id)
    root = make_root(part_id, col, skema_class="sensor")
    ids = ["VCC", "GND", "DO"]
    w, d = 32.0, 14.0

    def can(mb, top):
        mb.box_z0(w / 2 - 5.2, 3.6, top, 8.0, 4.8, 5.0, "M_Plastic_Black")
        mb.box_z0(w / 2 - 9.4, 3.6, top, 0.6, 0.5, 1.2, "M_Metal_Tin")

    _lm393_module(col, root, part_id, w, d, ids, tex_dir, "VIBRATION", can)
    return root, dict(category="sensors", name="Vibration sensor SW-420", budget="module", fidelity="behavioural",
                      pins=_module_pin_meta(ids),
                      description="A switch that rattles when the board is shaken or knocked. DO goes HIGH while it moves.",
                      limits=["Shake it with its button. The trimmer sets how long a knock keeps the output on."],
                      properties={"threshold": 0.5},
                      controls=[press("shake", "Shake")])


def build_line(part_id="line_tcrt5000", tex_dir=None):
    """TCRT5000 reflective sensor at the +X end, looking along +X like the obstacle sensor."""
    col = part_collection(part_id)
    root = make_root(part_id, col, skema_class="sensor")
    ids = ["VCC", "GND", "DO", "AO"]
    w, d = 32.0, 14.0

    def eye(mb, top):
        x, z = w / 2 + 0.6, top + 3.0
        mb.box((x, 0, z), (7.0, 10.2, 5.8), "M_Plastic_Black")
        mb.cylinder((x + 3.55, 2.4, z), 1.9, 0.5, "M_Plastic_Blue", segments=20, rot_deg=(0, 90, 0))
        mb.cylinder((x + 3.55, -2.4, z), 1.9, 0.5, "M_Hole", segments=20, rot_deg=(0, 90, 0))

    top = _lm393_module(col, root, part_id, w, d, ids, tex_dir, "LINE", eye)
    sense(col, root, "line", (w / 2 + 4.2, 0, top + 3.0), rot=(0, 90, 0), kind="reflect", fov_deg=10.0, range_m=0.025)
    return root, dict(category="sensors", name="Line sensor TCRT5000", budget="module", fidelity="behavioural",
                      pins=_module_pin_meta(ids),
                      description="Tells light from dark ground by its reflection, for line-following robots. DO goes HIGH over black.",
                      limits=["Set what is under it with the Ground control: 0 % is black tape, 100 % is white paper."],
                      properties={"threshold": 0.5},
                      controls=[slider("ground", "Ground brightness", 0, 100, 90, "%")])


def build_mq3(part_id="mq3", tex_dir=None):
    root, m = _build_mq(part_id, tex_dir, dict(
        name="Alcohol sensor MQ-3", gas="alcohol", label="MQ-3",
        properties={"heater_v": 5, "rl_ohm": 10000, "r0_ohm": 60000, "threshold_ppm": 500,
                    "curve": {"a": 209, "b": -1.504}}))
    m.update(description="Reacts to alcohol vapour, for example on someone's breath. AO rises with the concentration.",
             limits=["It has no warm-up time. Breathe on it with the control; the gas level of the room counts too."],
             controls=[slider("breath", "Alcohol in front of it", 0, 2000, 0, "ppm", step=10)])
    return root, m


def build_mq7(part_id="mq7", tex_dir=None):
    root, m = _build_mq(part_id, tex_dir, dict(
        name="Carbon monoxide sensor MQ-7", gas="co", label="MQ-7",
        properties={"heater_v": 5, "rl_ohm": 10000, "r0_ohm": 27000, "threshold_ppm": 100,
                    "curve": {"a": 99.042, "b": -1.518}}))
    m.update(description="Reacts to carbon monoxide, the gas of a bad stove. AO rises with the concentration.",
             limits=["It has no warm-up time and no heating cycle. Set the gas with the control; a fire in the room counts too."],
             controls=[slider("co", "Carbon monoxide", 0, 1000, 5, "ppm", step=5)])
    return root, m


def build_uv(part_id="uv_ml8511", tex_dir=None):
    spec = [("VCC", "power", 5, "VIN"), ("3V3", "power", V33), ("GND", "gnd", 0), ("OUT", "analog", V33),
            ("EN", "digital", V33)]
    b = Breakout(part_id, 12.7, 13.4, spec, "M_PCB_Purple", tex_dir, title="UV", title_at=(3.6, 5.3), title_size=1.1,
                 label_size=0.8)
    b.mb.box_z0(3.4, 0.6, b.top, 4.0, 3.7, 0.73, "M_Plastic_White")
    b.mb.box_z0(3.4, 0.6, b.top + 0.73, 1.4, 1.4, 0.04, "M_Glass")
    passives(b.mb, [(3.4, -2.8), (3.4, -4.8)], b.top)
    sense(b.col, b.root, "uv", (3.4, 0.6, b.top + 0.8), kind="light", fov_deg=120.0, range_m=0.0)
    return b.done(name="UV sensor ML8511",
                  description="Measures the ultraviolet light of the sun: OUT is about 1.0 V in the dark and rises with the UV index.",
                  limits=["It follows the UV index of the room. The part of the sky it sees is not simulated."],
                  properties={})


def build_pulse(part_id="pulse_sensor", tex_dir=None):
    """Round 16 mm heart rate sensor with a green light, three wires."""
    col = part_collection(part_id)
    root = make_root(part_id, col, skema_class="sensor")
    lay = Layout((-8.0, -8.0, 8.0, 8.0), background="#1b1c20")
    for sx in (-1, 1):
        lay.disc(sx * 1.7, 4.4, 1.9, "#e0322b")
    for i in range(12):
        half = 3.45 * (1 - i / 12)
        lay.rect(0, 3.9 - i * 0.36, 2 * half, 0.42, "#e0322b")
    for lb, y in (("S", 2.6), ("+", 0.0), ("-", -2.6)):
        lay.text(-5.6, y - 1.2, lb, 1.2, "#f4f4f0")
    img = lay.render(f"{tex_dir}/{part_id}_top.png", 256)
    textured(f"M_{part_id}_Top", img, 0.0, 0.45)
    mb = MeshBuilder("body")
    mb.cylinder((0, 0, T / 2), 8.0, T, "M_PCB_Black", segments=40)
    mb.cylinder((0, 0, T + 0.01), 7.9, 0.02, f"M_{part_id}_Top", segments=40, smooth=False)
    mb.decal((0, 0, T + 0.03), (11.0, 11.0), f"M_{part_id}_Top", facing="+z", uv_rect=(2.5 / 16, 2.5 / 16, 13.5 / 16, 13.5 / 16))
    mb.box_z0(0, -2.2, T, 2.4, 2.0, 0.9, "M_Chip")
    tips = wire_leads(mb, -7.4, 0, T / 2, 30.0, ("M_Wire_Black", "M_Wire_Red", "M_Servo_Blue"), gap=2.6)
    mb.build(col, root)
    emit_material("beat", "#39ff6a")
    m = MeshBuilder("light_beat")
    m.box_z0(0, 0.6, T + 0.02, 1.9, 1.6, 0.6, "M_Emit_beat")
    m.build(col, root, channel="single")
    for pid, c in zip(("GND", "VCC", "OUT"), tips):
        side_pin(col, root, pid, c, "-x")
    return root, dict(category="sensors", name="Heart rate sensor", budget="module", fidelity="behavioural",
                      pins=pin_meta([("GND", "gnd", 0, "- (black)"), ("VCC", "power", 5, "+ (red)"),
                                     ("OUT", "analog", 5, "S (signal)")]),
                      description="Shines green light into a fingertip and gives a wave that rises with every heartbeat.",
                      limits=["Put a finger on it with its switch and set the heart rate. The wave has no movement noise."],
                      properties={},
                      controls=[press("finger", "Finger on it", kind="switch", at=spot(0, 0, T + 0.5, 14)),
                                slider("bpm", "Heart rate", 40, 180, 72, "bpm")])


def build_loadcell(part_id="loadcell_hx711", tex_dir=None):
    """HX711 board with a 5 kg bar load cell and a round plate on it."""
    spec = [("VCC", "power", 5), ("SCK", "digital", 5), ("DT", "digital", 5), ("GND", "gnd", 0)]
    w, d = 34.0, 21.0
    b = Breakout(part_id, w, d, spec, "M_PCB_Green", tex_dir, title="HX711", title_at=(0.0, 8.6),
                 holes=[(w / 2 - 3.0, d / 2 - 3.0, 1.5), (w / 2 - 3.0, -d / 2 + 3.0, 1.5)])
    chip(b.mb, 0.0, 0.0, b.top, 9.9, 3.9, 1.5, 8)
    passives(b.mb, [(-6.8, 5.0), (-6.8, -5.0), (0.0, 5.4), (0.0, -5.4), (6.8, 5.4), (7.4, -5.4)], b.top)
    b.mb.cylinder((7.4, 1.6, b.top + 1.4), 2.0, 2.8, "M_Metal_Steel", segments=16)
    # the load cell bar stands behind the board, 80 x 12.7 x 12.7 mm, with its wires to the board
    cx, cy, bz = 12.0, 32.0, 6.0
    b.mb.box_z0(cx, cy, bz, 80.0, 12.7, 12.7, "M_Metal_Steel")
    b.mb.cylinder((cx - 4.0, cy - 6.36, bz + 6.35), 4.6, 0.1, "M_Hole", segments=24, rot_deg=(90, 0, 0), smooth=False)
    b.mb.cylinder((cx + 4.0, cy - 6.36, bz + 6.35), 4.6, 0.1, "M_Hole", segments=24, rot_deg=(90, 0, 0), smooth=False)
    b.mb.box_z0(cx, cy, bz + 12.7, 22.0, 9.0, 0.6, "M_Plastic_White")
    b.mb.box_z0(cx - 32.0, cy, 0, 16.0, 12.7, bz, "M_Plastic_Black")           # foot at the fixed end
    b.mb.cylinder((cx + 32.0, cy, bz + 12.7 + 2.5), 3.0, 5.0, "M_Metal_Steel", segments=16)
    b.mb.cylinder((cx + 32.0, cy, bz + 12.7 + 6.0), 24.0, 2.0, "M_Plastic_White", segments=48)
    for i, c in enumerate(("M_Wire_Red", "M_Wire_Black", "M_Plastic_White", "M_Plastic_Blue")):
        x = 7.0 + i * 1.6
        b.mb.cylinder((x, (d / 2 - 2.0 + cy - 6.35) / 2, b.top + 0.6), 0.5, cy - 6.35 - d / 2 + 2.0, c, segments=6,
                      rot_deg=(90, 0, 0))
    sense(b.col, b.root, "weight", (cx + 32.0, cy, bz + 20.0), kind="weight", fov_deg=0.0, range_m=0.0)
    return b.done(name="Scale: 5 kg load cell with HX711",
                  description="Weighs what is on its plate. The HX711 turns the bend of the bar into a 24-bit number.",
                  limits=["Set the weight with the control. Drift and temperature are not simulated.",
                          "One gram is 420 counts, so `scale.set_scale(420)` gives grams."],
                  properties={"counts_per_gram": 420, "sample_hz": 10},
                  controls=[slider("weight", "Weight on the plate", 0, 5000, 0, "g",
                                   at=spot(cx + 32.0, cy, bz + 20.0, 44))])
