"""Boards added in 0.4.0: Uno R4 Minima and WiFi, D1 mini, ESP32-C3 SuperMini, ESP32-S3 DevKitC, XIAO RP2040.

Same conventions as uno.py and devboards.py: no logos or wordmarks, generic silkscreen names, pin orders
from the published pinouts, component positions close to the real boards.
"""
import os

from ..common import PITCH, MeshBuilder, make_pin, make_root, part_collection, planar_uv
from ..materials import emit_material, textured
from ..module import chip, passives, side_pin
from ..pin_header import add_header
from ..texture2d import Layout, label_texture
from .devboards import Board, _done
from .uno import ANALOG_6, H, MOUNT_HOLES, P, T, TOP_8, TOP_10, W, _label, _pin_type

POWER_R4 = ["BOOT", "IOREF", "RESET", "3V3", "5V", "GND_1", "GND_2", "VIN"]
HEADERS_R4 = [(TOP_10, 0.74, 2.0), (TOP_8, 1.80, 2.0), (POWER_R4, 1.10, 0.1), (ANALOG_6, 2.00, 0.1)]
LEDS_R4 = {"l13": (31.5, 42.2, "#ffb21a", "L"), "tx": (31.5, 39.6, "#ffd21a", "TX"),
           "rx": (31.5, 37.0, "#ffd21a", "RX"), "power": (60.5, 41.5, "#38e05a", "ON")}


def _silk_r4(part_id, wifi, tex_dir):
    mask, trace, ink = "#0f5f74", "#0c5468", "#f4f4f0"
    lay = Layout((-W / 2, -H / 2, W / 2, H / 2), background=mask)
    for y in (17, 20, 23, 26):
        lay.line(*P(8, y), *P(24, y), 0.35, trace)
    for x, y in MOUNT_HOLES:
        lay.disc(*P(x, y), 2.4, "#c9ccce")
        lay.disc(*P(x, y), 1.6, "#101010")
    for pins, xi, yi in HEADERS_R4:
        for i, pid in enumerate(pins):
            x, y = P(xi * 25.4 + i * PITCH, yi * 25.4)
            lay.text(x, y - 3.6 if yi > 1 else y + 3.6, _label(pid), 1.0, ink, rot=90)
    lay.text(*P(47, 44.4), "DIGITAL (PWM~)", 1.5, ink)
    lay.text(*P(35, 9.2), "POWER", 1.4, ink)
    lay.text(*P(57, 9.2), "ANALOG IN", 1.4, ink)
    if wifi:
        lay.text(*P(18.0, 13.0), "UNO R4", 2.8, ink)
        lay.text(*P(18.0, 9.6), "WIFI compatible", 1.3, ink)
    else:
        lay.text(*P(51, 26.5), "UNO R4", 4.0, ink)
        lay.text(*P(51, 22.4), "MINIMA compatible", 1.6, ink)
    lay.text(*P(8.6, 52.0), "RESET", 1.0, ink)
    for x, y, _c, label in LEDS_R4.values():
        lay.text(*P(x + 1.8, y), label, 1.0, ink, align="LEFT")
    return lay.render(os.path.join(tex_dir, f"{part_id}_silkscreen.png"), 2048)


def build_uno_r4(part_id="uno_r4_minima", wifi=False, tex_dir=None):
    col = part_collection(part_id)
    root = make_root(part_id, col, skema_class="board", skema_mcu="ra4m1")
    textured(f"M_{part_id}_Silk", _silk_r4(part_id, wifi, tex_dir), 0.0, 0.45)
    pcb = MeshBuilder("pcb")
    pcb.box_z0(0, 0, 0, W, H, T, "M_PCB_Blue")
    pcb.build(col, root)
    face = MeshBuilder("pcb_top")
    face.quad((0, 0, T + 0.005), (W, H), f"M_{part_id}_Silk")
    planar_uv(face.build(col, root), rect_mm=(-W / 2, -H / 2, W / 2, H / 2))

    mb = MeshBuilder("components")
    x, y = P(2.6, 38.1)                                                     # USB-C, over the left edge
    mb.box_z0(x, y, T, 7.4, 9.0, 3.2, "M_Metal_Steel")
    mb.box((x - 3.71, y, T + 1.6), (0.05, 6.4, 1.3), "M_Hole")
    x, y = P(5.05, 7.6)                                                     # DC jack
    mb.box_z0(x, y, T, 13.7, 8.9, 10.9, "M_Plastic_Black")
    mb.cylinder((x - 6.9, y, T + 6.3), 3.2, 0.3, "M_Hole", segments=16, rot_deg=(0, 90, 0), smooth=False)
    x, y = P(36.0, 27.0) if not wifi else P(27.0, 20.5)                     # RA4M1, LQFP-64, 10 x 10 mm
    mb.box_z0(x, y, T + 0.1, 10.0, 10.0, 1.4, "M_Chip")
    for i in range(16):
        o = (i - 7.5) * 0.5
        for s in (-1, 1):
            mb.box_z0(x + o, y + s * 5.5, T, 0.22, 1.0, 0.25, "M_Metal_Tin")
            mb.box_z0(x + s * 5.5, y + o, T, 1.0, 0.22, 0.25, "M_Metal_Tin")
    mb.cylinder((x - 3.9, y + 3.9, T + 1.51), 0.45, 0.03, "M_Plastic_Grey", segments=12, smooth=False)
    x, y = P(17.5, 24.5)                                                    # buck converter and its coil
    mb.box_z0(x, y, T, 3.0, 3.0, 1.0, "M_Chip")
    mb.box_z0(x - 6.0, y, T, 5.0, 5.0, 3.0, "M_Plastic_Grey")
    for xx, yy in ((14.0, 30.0), (18.5, 30.0), (23.5, 32.0), (22.0, 15.5), (29.0, 32.5), (44.5, 37.5), (47.5, 37.5)):
        a, c = P(xx, yy)
        mb.box_z0(a, c, T, 2.0, 1.25, 0.5, "M_Ceramic_Tan")
    contacts = {}
    for ids, xi, yi in HEADERS_R4:
        x, y = P(xi * 25.4, yi * 25.4)
        contacts.update(zip(ids, add_header(mb, (x, y, T), cols=len(ids), kind="female")))
    if wifi:
        x, y = P(20.5, 38.0)                                                # the Wi-Fi module
        mb.box_z0(x, y, T, 15.4, 12.6, 0.8, "M_PCB_Black")
        mb.box_z0(x + 2.0, y, T + 0.8, 11.0, 12.0, 2.2, "M_Metal_Tin")
        textured(f"M_{part_id}_Can", label_texture(f"{part_id}_can", 9.0, 9.0, ["WIFI", "MODULE"], tex_dir,
                                                   bg="#c9ccce", fg="#4a4c4f", px=256), 0.4, 0.35)
        mb.decal((x + 2.0, y, T + 3.01), (9.0, 9.0), f"M_{part_id}_Can", facing="+z")
        mb.box_z0(*P(37.0, 46.0)[:2], T, 5.8, 3.0, 2.8, "M_Plastic_White")  # I2C plug
        x, y = P(48.5, 27.0)
        lay = Layout((0, 0, 29.0, 19.6), background="#0f5f74")
        for r in range(8):
            for c in range(12):
                lay.rect(1.7 + c * 2.33, 1.7 + r * 2.31, 1.5, 0.9, "#d8d2c4")
        textured(f"M_{part_id}_Dots", lay.render(os.path.join(tex_dir, f"{part_id}_dots.png"), 512), 0.0, 0.5)
        mb.box_z0(x, y, T, 29.0, 19.6, 0.25, "M_PCB_Blue")
        scr = MeshBuilder("screen")
        scr.decal((x, y, T + 0.26), (29.0, 19.6), f"M_{part_id}_Dots", facing="+z")
        scr.build(col, root, resolution="12x8", kind="led_matrix", controller="uno_r4")
    else:
        x, y = P(63.8, 27.0)                                                # debug plug
        for i in range(5):
            for s in (-1, 1):
                mb.box_z0(x + s * 0.64, y + (i - 2) * 1.27, T, 0.4, 0.4, 4.0, "M_Metal_Gold")
        mb.box_z0(x, y, T, 3.4, 7.0, 1.6, "M_Plastic_Black")
    rx, ry = P(8.6, 49.0)
    mb.box_z0(rx, ry, T, 4.6, 3.6, 1.7, "M_Metal_Steel")
    mb.build(col, root)
    cap = MeshBuilder("ctrl_reset")
    cap.box_z0(rx, ry, T + 1.7, 2.2, 1.4, 0.8, "M_Plastic_White")
    cap.build(col, root, origin_mm=(rx, ry, T + 1.7), skema_ctrl="press", axis="z", min=-0.3, max=0.0)
    for name, (x, y, lit, _lb) in LEDS_R4.items():
        emit_material(name, lit)
        m = MeshBuilder(f"light_{name}")
        m.box_z0(*P(x, y), T, 1.6, 0.8, 0.5, f"M_Emit_{name}")
        m.build(col, root, channel="single")
    pins = []
    for pid, c in contacts.items():
        make_pin(pid, root, col, c, direction="up")
        t, v = ("digital", 5) if pid == "BOOT" else _pin_type(pid)
        pin = {"id": pid, "label": _label(pid), "type": t, "voltage": v}
        if pid in ("5V", "IOREF"):
            pin["input_max_v"] = 6
        if pid == "VIN":
            pin["input_max_v"] = 24
        pins.append(pin)
    notes = ["It runs your sketch with the Uno R4 functions (12-bit analogRead, DAC on A0), not the Renesas chip itself: code that writes to its registers does not compile."]
    if wifi:
        name = "Uno R4 WiFi compatible"
        desc = "An Uno with a faster 32-bit chip, Wi-Fi and a 12 x 8 LED matrix. Shields for the Uno fit it."
        props = {"wifi": True}
    else:
        name = "Uno R4 Minima compatible"
        desc = "An Uno with a faster 32-bit chip, more memory and a real analog output on A0. Shields for the Uno fit it."
        props = {}
    return root, dict(category="boards", name=name, budget="large_board", pins=pins, fidelity="behavioural",
                      description=desc, limits=notes,
                      properties={"mcu": "ra4m1", "clock_hz": 48000000, "logic_v": 5, "builtin_led": "D13", **props})


HAL = "It runs your sketch with the ESP functions of Skema, not the chip itself: code that writes to its registers does not compile."


def _text(res, desc, *limits):
    res[1].update(description=desc, limits=list(limits))
    return res


def build_d1_mini(part_id="d1_mini", tex_dir=None):
    L, w = 34.2, 25.6
    b = Board(part_id, L, w, "M_PCB_Blue", "D1 MINI", tex_dir)
    x0 = 3.5 * PITCH + 1.2
    b.row(["RST", "A0", "D0", "D5", "D6", "D7", "D8", "3V3"], 11.43, x0)
    b.row(["TX", "RX", "D1", "D2", "D3", "D4", "GND", "5V"], -11.43, x0)
    b.silk.text(-9.6, 5.6, "ESP8266 MINI", 0.9)
    b.top = b.finish_silk()
    b.headers()
    b.rf_module(L / 2 - 12.2, 0, 16.0, 24.0, 15.0, ["WIFI", "MODULE"])
    b.usb("micro", -L / 2, 0)
    b.mb.box_z0(-L / 2 + 3.2, 7.6, b.top, 4.6, 3.0, 1.6, "M_Metal_Steel")
    b.button("rst", -L / 2 + 3.2, 7.6, (4.0, 3.0))
    b.led("gpio2", L / 2 - 1.6, -9.0, "#2a7aff")
    return _text(_done(b, "D1 mini (ESP8266)", "esp8266", "esp8266",
                       {"flash_mb": 4, "wifi": True, "builtin_led": "D4", "usb_out_pins": ["5V"]}, fidelity="behavioural"),
                 "A tiny Wi-Fi board that fits a breadboard with room on both sides. The same chip as the NodeMCU.", HAL,
                 "Wire uses D2 (SDA) and D1 (SCL).")


def build_esp32_c3(part_id="esp32_c3_supermini", tex_dir=None):
    L, w = 22.5, 18.0
    b = Board(part_id, L, w, "M_PCB_Black", "C3", tex_dir)
    x0 = 3.5 * PITCH
    # USB at -X: seen from above with the USB up, the left column is the -Y row here, read from the USB
    left = ["GPIO5", "GPIO6", "GPIO7", "GPIO8", "GPIO9", "GPIO10", "GPIO20", "GPIO21"]
    right = ["5V", "GND", "3V3", "GPIO4", "GPIO3", "GPIO2", "GPIO1", "GPIO0"]
    b.row(list(reversed(left)), 7.62, x0, label_size=0.75)
    b.row(list(reversed(right)), -7.62, x0, label_size=0.75)
    b.top = b.finish_silk()
    b.headers()
    b.usb("c", -L / 2, 0)
    chip(b.mb, 1.4, 0.0, b.top, 5.0, 5.0, 0.9, 5)
    b.mb.box_z0(L / 2 - 2.0, 0.0, b.top, 1.6, 7.0, 1.0, "M_Plastic_Red")    # chip antenna
    b.mb.box_z0(6.6, 0.0, b.top, 2.0, 1.6, 0.7, "M_Metal_Steel")
    b.button("boot", -3.6, 3.3, (2.4, 2.0))
    b.button("rst", -3.6, -3.3, (2.4, 2.0))
    b.led("gpio8", 5.6, 3.4, "#2a7aff")
    b.led("power", 5.6, -3.4, "#ff3020")
    return _text(_done(b, "ESP32-C3 SuperMini", "esp32", "esp32c3",
                       {"flash_mb": 4, "wifi": True, "bluetooth": True, "builtin_led": "GPIO8", "usb_out_pins": ["5V"]},
                       fidelity="behavioural"),
                 "A coin-sized Wi-Fi board with USB-C and 13 pins to use. Its blue LED is on GPIO8 and lights on LOW.", HAL,
                 "Bluetooth is not simulated. Wire uses GPIO8 (SDA) and GPIO9 (SCL).")


def build_esp32_s3(part_id="esp32_s3_devkitc", tex_dir=None):
    L, w = 69.0, 25.5
    b = Board(part_id, L, w, "M_PCB_Black", "ESP32-S3 DEV BOARD", tex_dir)
    g = lambda *n: [f"GPIO{i}" for i in n]  # noqa: E731
    left = ["3V3", "3V3", "RST"] + g(4, 5, 6, 7, 15, 16, 17, 18, 8, 3, 46, 9, 10, 11, 12, 13, 14) + ["5V", "GND"]
    right = ["GND", "TX", "RX"] + g(1, 2, 42, 41, 40, 39, 38, 37, 36, 35, 0, 45, 48, 47, 21, 20, 19) + ["GND", "GND"]
    x0 = 10.5 * PITCH + 2.6
    b.row(left, 11.43, x0, label_size=0.8)
    b.row(right, -11.43, x0, label_size=0.8)
    b.silk.text(-13.0, 0.0, "ESP32-S3 DEV BOARD", 1.3)
    b.top = b.finish_silk()
    b.headers()
    b.rf_module(L / 2 - 12.75, 0, 18.0, 25.5, 17.6, ["S3 WIFI+BT", "MODULE"])
    b.usb("micro", -L / 2, 5.6)
    b.usb("micro", -L / 2, -5.6)
    b.button("boot", -L / 2 + 10.0, 4.6, (3.0, 3.6))
    b.button("rst", -L / 2 + 10.0, -4.6, (3.0, 3.6))
    chip(b.mb, -17.5, 4.6, b.top, 5.0, 5.0, 1.0, 4)
    chip(b.mb, -17.5, -4.6, b.top, 3.0, 3.0, 1.0, 2)
    passives(b.mb, [(-12.0, 5.0), (-12.0, -5.0), (-8.0, 5.0), (-22.0, 0.0)], b.top)
    b.mb.box_z0(-4.6, 0.0, b.top, 5.0, 5.0, 1.5, "M_LED_Pixel")
    emit_material("rgb", "#ffffff")
    m = MeshBuilder("light_rgb")
    m.cylinder((-4.6, 0.0, b.top + 1.52), 1.9, 0.04, "M_Emit_rgb", segments=16, smooth=False)
    m.build(b.col, b.root, channel="rgb", index=0)
    b.led("power", -8.0, -5.4, "#ff3020")
    return _text(_done(b, "ESP32-S3 DevKitC", "esp32", "esp32s3",
                       {"flash_mb": 8, "wifi": True, "bluetooth": True, "builtin_led": "GPIO48", "usb_out_pins": ["5V"]},
                       fidelity="behavioural"),
                 "The newer ESP32 with two USB ports, 36 pins to use and a colour LED on GPIO48.", HAL,
                 "Bluetooth and the second core are not simulated. Wire uses GPIO8 (SDA) and GPIO9 (SCL).")


XIAO = {"D0": 26, "D1": 27, "D2": 28, "D3": 29, "D4": 6, "D5": 7, "D6": 0, "D7": 1, "D8": 2, "D9": 4, "D10": 3}


def build_xiao(part_id="xiao_rp2040", tex_dir=None):
    L, w = 21.0, 17.8
    b = Board(part_id, L, w, "M_PCB_Black", "XIAO", tex_dir)
    x0 = 3 * PITCH
    left = ["D0", "D1", "D2", "D3", "D4", "D5", "D6"]      # from the USB, on its left seen from above
    right = ["5V", "GND", "3V3", "D10", "D9", "D8", "D7"]
    b.row(list(reversed(left)), -7.62, x0, label_size=0.9)
    b.row(list(reversed(right)), 7.62, x0, label_size=0.9)
    b.top = b.finish_silk()
    b.headers()
    b.usb("c", -L / 2, 0)
    b.mb.box_z0(4.2, 0.0, b.top, 11.0, 11.4, 1.7, "M_Metal_Tin")
    textured(f"M_{part_id}_Can", label_texture(f"{part_id}_can", 9.0, 7.0, ["RP2040", "TINY BOARD"], tex_dir,
                                               bg="#c9ccce", fg="#4a4c4f", px=256), 0.4, 0.35)
    b.mb.decal((4.2, 0.0, b.top + 1.71), (9.0, 7.0), f"M_{part_id}_Can", facing="+z")
    b.button("boot", -3.0, 4.4, (1.8, 1.6))
    b.button("rst", -3.0, -4.4, (1.8, 1.6))
    b.led("user", -3.0, 2.2, "#ff3020")
    res = _text(_done(b, "XIAO RP2040", "rp2040", "rp2040",
                      {"flash_mb": 2, "builtin_led": "GP17", "usb_out_pins": ["5V"]}),
                "The chip of the Pico on a board the size of a thumb, with 11 pins to use.",
                "Its colour LED (NeoPixel on GP12) is not shown; the user LED lights on LOW.",
                "Wire uses D4 (SDA) and D5 (SCL).")
    for pin in res[1]["pins"]:
        if pin["id"] in XIAO:
            pin["label"] = f"{pin['id']} (GP{XIAO[pin['id']]})"
            if pin["id"] in ("D0", "D1", "D2", "D3"):
                pin["type"] = "analog"
            if pin["id"] in ("D4", "D5"):
                pin["type"] = "i2c"
    return res
