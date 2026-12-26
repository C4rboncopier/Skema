"""to_package family: TO-92 (small transistors) and TO-220 (power transistors, MOSFETs, regulators).

Seating plane z = 0 = breadboard surface; legs point down (pins -Z) on the 2.54 mm grid, left to
right as seen from the front (the flat / printed face looks toward -Y). The printed part number is a
small decal texture (generic JEDEC numbers only, no maker logos).
"""
from .common import PITCH, MeshBuilder, make_pin, make_root, part_collection
from .materials import textured
from .texture2d import label_texture

PARTS = {
    "npn_2n2222": dict(pkg="TO-92", pins=["E", "B", "C"], text=["2N", "2222A"], name="NPN transistor 2N2222A",
                       props={"type": "npn", "hfe": 100, "vce_max": 40, "ic_max_a": 0.6}),
    "pnp_2n2907": dict(pkg="TO-92", pins=["E", "B", "C"], text=["2N", "2907A"], name="PNP transistor 2N2907A",
                       props={"type": "pnp", "hfe": 100, "vce_max": -60, "ic_max_a": -0.6}),
    "tip120": dict(pkg="TO-220", pins=["B", "C", "E"], text=["TIP120"], name="Darlington transistor TIP120",
                   props={"type": "npn_darlington", "hfe": 1000, "vce_max": 60, "ic_max_a": 5}),
    "mosfet_irlz44n": dict(pkg="TO-220", pins=["G", "D", "S"], text=["IRLZ44N"], name="N-channel MOSFET (logic level)",
                           props={"type": "nmos", "vgs_th": 2.0, "rds_on_ohm": 0.022, "vds_max": 55}),
    "npn_bc547": dict(pkg="TO-92", pins=["C", "B", "E"], text=["BC", "547B"], name="NPN transistor BC547",
                      props={"type": "npn", "hfe": 290, "vce_max": 45, "ic_max_a": 0.1},
                      desc="A small NPN transistor for up to 100 mA: a little current into the base switches a bigger one on.",
                      limits=["It works as a switch: on or off, not as an amplifier."]),
    "pnp_bc557": dict(pkg="TO-92", pins=["C", "B", "E"], text=["BC", "557B"], name="PNP transistor BC557",
                      props={"type": "pnp", "hfe": 290, "vce_max": -45, "ic_max_a": -0.1},
                      desc="A small PNP transistor for up to 100 mA. Pull its base low to switch the plus side on.",
                      limits=["It works as a switch: on or off, not as an amplifier."]),
    "nmos_2n7000": dict(pkg="TO-92", pins=["S", "G", "D"], text=["2N", "7000"], name="N-channel MOSFET 2N7000",
                        props={"type": "nmos", "vgs_th": 2.0, "rds_on_ohm": 1.8, "vds_max": 60},
                        desc="A small MOSFET for up to 200 mA. A voltage on the gate switches it on, with no gate current.",
                        limits=["It works as a switch: on or off."]),
    "ds18b20": dict(pkg="TO-92", pins=["GND", "DQ", "VDD"], text=["DS18", "B20"], name="Temperature sensor DS18B20", cat="sensors",
                    types={"GND": ("gnd", 0), "DQ": ("onewire", 5), "VDD": ("power", 5)},
                    props={"resolution_bits": 12},
                    desc="A digital thermometer, exact to half a degree. Many of them can share one wire.",
                    limits=["DQ needs a 4.7 kΩ resistor to the supply. Parasite power and alarms are not simulated."]),
    "lm35": dict(pkg="TO-92", pins=["VCC", "OUT", "GND"], text=["LM35", "DZ"], name="Temperature sensor LM35", cat="sensors",
                 types={"GND": ("gnd", 0), "OUT": ("analog", 5), "VCC": ("power", 5)}, props={},
                 desc="Gives 10 mV for each degree Celsius: 0.25 V at 25 °C.",
                 limits=["It reads from 0 °C to 100 °C, like the LM35DZ wired without a negative supply."]),
    "tmp36": dict(pkg="TO-92", pins=["VCC", "OUT", "GND"], text=["TMP", "36"], name="Temperature sensor TMP36", cat="sensors",
                  types={"GND": ("gnd", 0), "OUT": ("analog", 5), "VCC": ("power", 5)}, props={},
                  desc="Gives 0.5 V at 0 °C and 10 mV more for each degree, so it also reads below zero.",
                  limits=["It reads from -40 °C to 125 °C."]),
    "hall_a3144": dict(pkg="TO-92", pins=["VCC", "GND", "OUT"], text=["A3144"], name="Magnet sensor A3144 (Hall)", cat="sensors",
                       types={"GND": ("gnd", 0), "OUT": ("digital", 5), "VCC": ("power", 5)},
                       props={"closes_at_mt": 10, "opens_at_mt": 5},
                       controls=[{"kind": "switch", "id": "magnet", "label": "Magnet near it", "action": {"kind": "script"}, "start": False}],
                       desc="Pulls OUT to ground when the south pole of a magnet comes near, for speed and door sensors.",
                       limits=["OUT needs a pull-up, for example INPUT_PULLUP. Bring the magnet with its control or set a magnetic field in the room."]),
    "regulator_ams1117": dict(pkg="TO-220", pins=["GND", "OUT", "IN"], text=["LD1117", "3.3V"], name="Voltage regulator 3.3 V (LD1117)", cat="power",
                              props={"vout": 3.3, "vin_max": 15.0, "iout_max_a": 0.8, "dropout_v": 1.1},
                              desc="Makes a steady 3.3 V from 4.5 V to 15 V, for ESP boards and 3.3 V sensors.",
                              limits=["It does not heat up with the load, but a supply over 15 V burns it."]),
    "regulator_7805": dict(pkg="TO-220", pins=["IN", "GND", "OUT"], text=["7805"], name="Voltage regulator 7805",
                           props={"vout": 5.0, "vin_min": 7.0, "vin_max": 35.0, "iout_max_a": 1.0}),
}

PIN_LABEL = {"E": "E", "B": "B", "C": "C", "G": "G", "D": "D", "S": "S", "IN": "IN", "GND": "GND", "OUT": "OUT"}


def _pin_type(pid):
    return {"GND": "gnd", "IN": "power", "OUT": "power"}.get(pid, "passive")


def build(part_id="npn_2n2222", leg_below=6.0, tex_dir=None):
    p = PARTS[part_id]
    col = part_collection(part_id)
    root = make_root(part_id, col, skema_class="passive")
    xs = [-PITCH, 0.0, PITCH]
    body = MeshBuilder("body")
    legs = MeshBuilder("legs")

    if p["pkg"] == "TO-92":
        r, h, z0, flat = 2.4, 4.6, 3.0, -1.0
        faces = body.cylinder((0, 0, z0 + h / 2), r, h, "M_Plastic_Black", segments=20)
        for f in faces:
            for v in f.verts:
                if v.co.y < flat * 0.001:
                    v.co.y = flat * 0.001
        img = label_texture(f"{part_id}_label", 3.6, 3.0, p["text"], tex_dir, px=128)
        textured(f"M_{part_id}_Label", img, 0.0, 0.5)
        body.decal((0, flat - 0.01, z0 + h / 2 + 0.3), (3.6, 3.0), f"M_{part_id}_Label", facing="-y")
        for x in xs:  # legs leave the body 1.27 mm apart and splay to the grid
            xb = x / 2
            legs.box_z0(xb, 0, z0 - 1.2, 0.45, 0.4, 1.3, "M_Metal_Tin")
            legs.box_z0((x + xb) / 2, 0, z0 - 1.4, abs(x - xb) + 0.45, 0.4, 0.35, "M_Metal_Tin")
            legs.box_z0(x, 0, -leg_below, 0.45, 0.4, leg_below + z0 - 1.1, "M_Metal_Tin")
        budget = "passive"
    else:  # TO-220, standing, tab at the back
        w, d, h, z0 = 10.0, 4.5, 9.0, 3.5
        body.box_z0(0, 0, z0, w, d, h, "M_Plastic_Black")
        ty = d / 2 - 0.65
        body.box_z0(0, ty, z0, w, 1.3, h + 6.5, "M_Metal_Tin")  # tab runs behind the body and above it
        hz = z0 + h + 3.4
        body.cylinder((0, ty, hz), 1.8, 1.32, "M_Hole", segments=16, rot_deg=(90, 0, 0), smooth=False)
        img = label_texture(f"{part_id}_label", 8.0, 4.0, p["text"], tex_dir, px=256)
        textured(f"M_{part_id}_Label", img, 0.0, 0.5)
        body.decal((0, -d / 2 - 0.01, z0 + h * 0.55), (8.0, 4.0), f"M_{part_id}_Label", facing="-y")
        for x in xs:
            legs.box_z0(x, 0, z0 - 1.5, 1.3, 0.5, 1.6, "M_Metal_Tin")   # wide shoulder
            legs.box_z0(x, 0, -leg_below, 0.8, 0.5, leg_below + z0 - 1.4, "M_Metal_Tin")
        budget = "passive"
    body.build(col, root)
    legs.build(col, root)

    pins = []
    for pid, x in zip(p["pins"], xs):
        make_pin(pid, root, col, (x, 0, -leg_below), direction="down")
        if "types" in p:
            t, v = p["types"][pid]
            pins.append({"id": pid, "label": pid, "type": t, "voltage": v})
        else:
            pins.append({"id": pid, "label": PIN_LABEL[pid], "type": _pin_type(pid),
                         **({"direction": "input"} if pid == "IN" else {})})
    cat = p.get("cat") or ("power" if part_id.startswith("regulator") else "basic")
    return root, dict(category=cat, description=p.get("desc"), limits=p.get("limits"), controls=p.get("controls"), name=p["name"], budget=budget, pins=pins, fidelity="behavioural",
                      properties=dict(p["props"], package=p["pkg"]))
