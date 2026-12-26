"""dip family: DIP-8, DIP-14 and DIP-16 chips (the 74HC family, 555, comparator, drivers, ADC).

Seating plane z = 0 = breadboard surface. Legs point down (pins at -Z) on the 2.54 mm grid in two
rows 7.62 mm (0.3 inch) apart, so a chip straddles the breadboard centre gap: pins 1..N/2 run along the
-Y row left to right, pins N/2+1..N come back along the +Y row right to left (seen from above, notch
at the left end = -X, pin 1 at the bottom-left). The printed part number is a decal texture with the
generic type name only (no maker logo, ADR-004).
"""
import math

import bmesh
from mathutils import Vector

from .common import MM, PITCH, MeshBuilder, make_pin, make_root, part_collection
from .materials import textured
from .texture2d import label_texture

ROW_SPACING = 7.62  # mm, 0.3 inch
BODY_W = 6.4  # mm
BODY_H = 3.3  # mm
STANDOFF = 0.4  # mm, body bottom above the seating plane
LEG_BELOW = 3.6  # mm, leg tip below the seating plane


# Pin names by physical pin number (1-based). Inputs end in A/B, outputs in Y.
QUAD_2IN = ["1A", "1B", "1Y", "2A", "2B", "2Y", "GND", "3Y", "3A", "3B", "4Y", "4A", "4B", "VCC"]
QUAD_NOR = ["1Y", "1A", "1B", "2Y", "2A", "2B", "GND", "3A", "3B", "3Y", "4A", "4B", "4Y", "VCC"]
HEX_NOT = ["1A", "1Y", "2A", "2Y", "3A", "3Y", "GND", "4Y", "4A", "5Y", "5A", "6Y", "6A", "VCC"]
SR595 = ["QB", "QC", "QD", "QE", "QF", "QG", "QH", "GND", "QHS", "SRCLR", "SRCLK", "RCLK", "OE", "SER", "QA", "VCC"]

TRI_3IN = ["1A", "1B", "2A", "2B", "2C", "2Y", "GND", "3Y", "3A", "3B", "3C", "1Y", "1C", "VCC"]
DUAL_4IN = ["1A", "1B", "NC1", "1C", "1D", "1Y", "GND", "2Y", "2A", "2B", "NC2", "2C", "2D", "VCC"]

TT_2IN = {
    "nand": [(0, 0, 1), (0, 1, 1), (1, 0, 1), (1, 1, 0)],
    "nor": [(0, 0, 1), (0, 1, 0), (1, 0, 0), (1, 1, 0)],
    "and": [(0, 0, 0), (0, 1, 0), (1, 0, 0), (1, 1, 1)],
    "or": [(0, 0, 0), (0, 1, 1), (1, 0, 1), (1, 1, 1)],
    "xor": [(0, 0, 0), (0, 1, 1), (1, 0, 1), (1, 1, 0)],
}

PARTS = {
    "ic_74hc00": dict(text="74HC00", name="74HC00 quad 2-input NAND", order=QUAD_2IN, fn="nand", gates=4,
                      desc="Four independent 2-input NAND gates (DIP-14). Y = NOT (A AND B)."),
    "ic_74hc02": dict(text="74HC02", name="74HC02 quad 2-input NOR", order=QUAD_NOR, fn="nor", gates=4,
                      desc="Four independent 2-input NOR gates (DIP-14). Y = NOT (A OR B). Outputs are on pins 1, 4, 10 "
                           "and 13, unlike the 74HC00/08/32/86."),
    "ic_74hc04": dict(text="74HC04", name="74HC04 hex inverter", order=HEX_NOT, fn="not", gates=6,
                      desc="Six independent inverters (DIP-14). Y = NOT A."),
    "ic_74hc08": dict(text="74HC08", name="74HC08 quad 2-input AND", order=QUAD_2IN, fn="and", gates=4,
                      desc="Four independent 2-input AND gates (DIP-14). Y = A AND B."),
    "ic_74hc14": dict(text="74HC14", name="74HC14 hex Schmitt-trigger inverter", order=HEX_NOT, fn="schmitt", gates=6,
                      desc="Six Schmitt-trigger inverters (DIP-14). Y = NOT A, with hysteresis: the output switches "
                           "low when the input rises past about 0.6 x VCC and high again when it falls below about "
                           "0.4 x VCC."),
    "ic_74hc32": dict(text="74HC32", name="74HC32 quad 2-input OR", order=QUAD_2IN, fn="or", gates=4,
                      desc="Four independent 2-input OR gates (DIP-14). Y = A OR B."),
    "ic_74hc86": dict(text="74HC86", name="74HC86 quad 2-input XOR", order=QUAD_2IN, fn="xor", gates=4,
                      desc="Four independent 2-input exclusive-OR gates (DIP-14). Y = A XOR B."),
    "ic_74hc595": dict(text="74HC595", name="74HC595 8-bit shift register with output latch", order=SR595,
                       fn="shift595", gates=0,
                       desc="8-bit serial-in, parallel-out shift register with an 8-bit output latch and tri-state "
                            "outputs (DIP-16). SER is shifted in on the rising edge of SRCLK; RCLK copies the shift "
                            "register to the outputs QA..QH on its rising edge; OE (active low) releases the outputs; "
                            "SRCLR (active low) clears the shift register; QH' (pin 9) is the last shift stage for "
                            "daisy-chaining."),
}

L, H, X, UP, DN = "L", "H", "x", "rising", "falling"

# Chips described whole: `outs` are the output pins, `low` the active-low ones (drawn with a bar in the
# label), `types` pins that are not digital, `table` the function table, `notes` what to know.
BLOCKS = {
    "ic_74hc10": dict(text="74HC10", name="74HC10 triple 3-input NAND", order=TRI_3IN, outs=["1Y", "2Y", "3Y"],
                      desc="Three independent 3-input NAND gates (DIP-14). Y = NOT (A AND B AND C).",
                      table=(["A", "B", "C", "Y"], [[1, 1, 1, 0], [0, X, X, 1], [X, 0, X, 1], [X, X, 0, 1]])),
    "ic_74hc11": dict(text="74HC11", name="74HC11 triple 3-input AND", order=TRI_3IN, outs=["1Y", "2Y", "3Y"],
                      desc="Three independent 3-input AND gates (DIP-14). Y = A AND B AND C.",
                      table=(["A", "B", "C", "Y"], [[1, 1, 1, 1], [0, X, X, 0], [X, 0, X, 0], [X, X, 0, 0]])),
    "ic_74hc27": dict(text="74HC27", name="74HC27 triple 3-input NOR", order=TRI_3IN, outs=["1Y", "2Y", "3Y"],
                      desc="Three independent 3-input NOR gates (DIP-14). Y = NOT (A OR B OR C).",
                      table=(["A", "B", "C", "Y"], [[0, 0, 0, 1], [1, X, X, 0], [X, 1, X, 0], [X, X, 1, 0]])),
    "ic_74hc20": dict(text="74HC20", name="74HC20 dual 4-input NAND", order=DUAL_4IN, outs=["1Y", "2Y"],
                      desc="Two independent 4-input NAND gates (DIP-14). Y = NOT (A AND B AND C AND D).",
                      table=(["A", "B", "C", "D", "Y"], [[1, 1, 1, 1, 0], [0, X, X, X, 1], [X, 0, X, X, 1],
                                                         [X, X, 0, X, 1], [X, X, X, 0, 1]])),
    "ic_74hc74": dict(text="74HC74", name="74HC74 dual D flip-flop",
                      order=["1CLR", "1D", "1CLK", "1PRE", "1Q", "1QN", "GND", "2QN", "2Q", "2PRE", "2CLK", "2D",
                             "2CLR", "VCC"],
                      outs=["1Q", "1QN", "2Q", "2QN"], low=["1CLR", "1PRE", "2CLR", "2PRE"],
                      desc="Two D flip-flops with preset and clear (DIP-14). Q takes the level of D on the rising edge "
                           "of CLK and keeps it.",
                      table=(["PRE", "CLR", "CLK", "D", "Q", "QN"],
                             [[L, H, X, X, H, L], [H, L, X, X, L, H], [H, H, UP, H, H, L], [H, H, UP, L, L, H],
                              [H, H, L, X, "keeps", "keeps"]]),
                      notes=["Tie PRE and CLR to VCC when you do not use them.",
                             "QN wired back to D divides the clock by two."]),
    "ic_74hc112": dict(text="74HC112", name="74HC112 dual JK flip-flop",
                       order=["1CLK", "1K", "1J", "1PRE", "1Q", "1QN", "2QN", "GND", "2Q", "2PRE", "2J", "2K", "2CLK",
                              "2CLR", "1CLR", "VCC"],
                       outs=["1Q", "1QN", "2Q", "2QN"], low=["1CLR", "1PRE", "2CLR", "2PRE"],
                       desc="Two JK flip-flops with preset and clear (DIP-16). They act on the falling edge of CLK.",
                       table=(["PRE", "CLR", "CLK", "J", "K", "Q"],
                              [[L, H, X, X, X, H], [H, L, X, X, X, L], [H, H, DN, L, L, "keeps"], [H, H, DN, H, L, H],
                               [H, H, DN, L, H, L], [H, H, DN, H, H, "toggles"]]),
                       notes=["J and K both HIGH: the output flips on every falling clock edge.",
                              "Tie PRE and CLR to VCC when you do not use them."]),
    "ic_74hc125": dict(text="74HC125", name="74HC125 quad tri-state buffer",
                       order=["1OE", "1A", "1Y", "2OE", "2A", "2Y", "GND", "3Y", "3A", "3OE", "4Y", "4A", "4OE", "VCC"],
                       outs=["1Y", "2Y", "3Y", "4Y"], low=["1OE", "2OE", "3OE", "4OE"],
                       desc="Four buffers that can let go of their output (DIP-14). Y = A while OE is LOW.",
                       table=(["OE", "A", "Y"], [[L, L, L], [L, H, H], [H, X, "off"]]),
                       notes=["Several outputs may share one wire as long as only one OE is LOW at a time."]),
    "ic_74hc138": dict(text="74HC138", name="74HC138 3-to-8 decoder",
                       order=["A", "B", "C", "G2A", "G2B", "G1", "Y7", "GND", "Y6", "Y5", "Y4", "Y3", "Y2", "Y1", "Y0",
                              "VCC"],
                       outs=[f"Y{i}" for i in range(8)], low=["G2A", "G2B"] + [f"Y{i}" for i in range(8)],
                       desc="Turns a 3-bit number into one of eight outputs (DIP-16). The chosen output goes LOW, the "
                            "others stay HIGH. A is the lowest bit.",
                       table=(["G1", "G2A", "G2B", "C", "B", "A", "Effect"],
                              [[L, X, X, X, X, X, "all outputs HIGH"], [X, H, X, X, X, X, "all outputs HIGH"],
                               [X, X, H, X, X, X, "all outputs HIGH"], [H, L, L, L, L, L, "Y0 LOW"],
                               [H, L, L, L, L, H, "Y1 LOW"], [H, L, L, H, H, H, "Y7 LOW"]]),
                       notes=["Wire G1 to VCC, G2A and G2B to GND to keep it on."]),
    "ic_74hc157": dict(text="74HC157", name="74HC157 quad 2-to-1 multiplexer",
                       order=["S", "1A", "1B", "1Y", "2A", "2B", "2Y", "GND", "3Y", "3B", "3A", "4Y", "4B", "4A", "E",
                              "VCC"],
                       outs=["1Y", "2Y", "3Y", "4Y"], low=["E"],
                       desc="Four switches that pass input A or input B, chosen together by S (DIP-16).",
                       table=(["E", "S", "Y"], [[H, X, L], [L, L, "A"], [L, H, "B"]]),
                       notes=["Wire E to GND to keep it on."]),
    "ic_74hc161": dict(text="74HC161", name="74HC161 4-bit counter",
                       order=["CLR", "CLK", "A", "B", "C", "D", "ENP", "GND", "LOAD", "ENT", "QD", "QC", "QB", "QA",
                              "RCO", "VCC"],
                       outs=["QA", "QB", "QC", "QD", "RCO"], low=["CLR", "LOAD"],
                       desc="Counts clock pulses from 0 to 15 in binary (DIP-16). QA is the lowest bit; RCO is HIGH at "
                            "15 to run a second counter.",
                       table=(["CLR", "LOAD", "ENP", "ENT", "CLK", "Effect"],
                              [[L, X, X, X, X, "cleared to 0 at once"], [H, L, X, X, UP, "loads D C B A"],
                               [H, H, H, H, UP, "counts up"], [H, H, L, X, UP, "keeps"], [H, H, X, L, UP, "keeps"]]),
                       notes=["To count: CLR, LOAD, ENP and ENT to VCC, pulses on CLK."]),
    "ic_74hc165": dict(text="74HC165", name="74HC165 8-bit parallel-in shift register",
                       order=["PL", "CLK", "E", "F", "G", "H", "QHN", "GND", "QH", "SER", "A", "B", "C", "D", "INH",
                              "VCC"],
                       outs=["QH", "QHN"], low=["PL"],
                       desc="Reads eight inputs with three wires (DIP-16). PL LOW copies A..H; each rising edge of CLK "
                            "then moves the next one to QH, H first.",
                       table=(["PL", "INH", "CLK", "Effect"],
                              [[L, X, X, "loads A..H"], [H, L, UP, "shifts one place, SER enters at A"],
                               [H, H, X, "keeps"]]),
                       notes=["Wire INH to GND. Arduino: pulse PL LOW, then read QH and pulse CLK eight times.",
                              "QH of one chip to SER of the next reads 16 inputs with the same three wires."]),
    "ic_74hc283": dict(text="74HC283", name="74HC283 4-bit adder",
                       order=["S2", "B2", "A2", "S1", "A1", "B1", "C0", "GND", "C4", "S4", "B4", "A4", "S3", "A3", "B3",
                              "VCC"],
                       outs=["S1", "S2", "S3", "S4", "C4"],
                       desc="Adds two 4-bit numbers and a carry (DIP-16). A1, B1 and S1 are the lowest bits; C4 is the "
                            "carry out.",
                       table=(["A", "B", "C0", "S", "C4"], [[3, 4, 0, 7, 0], [9, 6, 0, 15, 0], [9, 6, 1, 0, 1],
                                                            [15, 15, 1, 15, 1]]),
                       notes=["Wire C0 to GND when there is no carry in. C4 to C0 of a second chip adds 8-bit numbers.",
                              "The table shows the 4-bit values as decimal numbers."]),
    "ic_74hc85": dict(text="74HC85", name="74HC85 4-bit comparator",
                      order=["B3", "ILT", "IEQ", "IGT", "OGT", "OEQ", "OLT", "GND", "B0", "A0", "B1", "A1", "A2", "B2",
                             "A3", "VCC"],
                      outs=["OGT", "OEQ", "OLT"], label={"ILT": "A<B in", "IEQ": "A=B in", "IGT": "A>B in",
                                                         "OGT": "A>B", "OEQ": "A=B", "OLT": "A<B"},
                      desc="Compares two 4-bit numbers (DIP-16) and says which one is larger. A0 and B0 are the lowest bits.",
                      table=(["A and B", "A>B", "A=B", "A<B"], [["A larger", H, L, L], ["equal", L, H, L],
                                                                 ["B larger", L, L, H]]),
                      notes=["One chip alone: wire A=B in to VCC, A<B in and A>B in to GND."]),
    "ic_74hc4511": dict(text="74HC4511", name="74HC4511 BCD to 7-segment driver",
                        order=["B", "C", "LT", "BL", "LE", "D", "A", "GND", "e", "d", "c", "b", "a", "g", "f", "VCC"],
                        outs=["a", "b", "c", "d", "e", "f", "g"], low=["LT", "BL"],
                        desc="Shows a 4-bit number from 0 to 9 on a common cathode digit (DIP-16). A is the lowest bit.",
                        table=(["LE", "BL", "LT", "D C B A", "Effect"],
                               [[X, X, L, X, "every segment on"], [X, L, H, X, "blank"], [L, H, H, "0 to 9", "the digit"],
                                [L, H, H, "10 to 15", "blank"], [H, H, H, X, "keeps the digit"]]),
                        notes=["Wire LT and BL to VCC, LE to GND, and a resistor of about 330 Ω in each segment."]),
    "ic_74hc4017": dict(text="74HC4017", name="74HC4017 decade counter",
                        order=["Q5", "Q1", "Q0", "Q2", "Q6", "Q7", "Q3", "GND", "Q8", "Q4", "Q9", "CO", "CE", "CLK",
                               "RST", "VCC"],
                        outs=[f"Q{i}" for i in range(10)] + ["CO"], low=["CE"],
                        desc="Ten outputs, one HIGH at a time; each clock pulse moves on to the next (DIP-16). Made for "
                             "running lights.",
                        table=(["RST", "CE", "CLK", "Effect"], [[H, X, X, "back to Q0"], [L, L, UP, "next output"],
                                                               [L, H, X, "keeps"]]),
                        notes=["Wire CE and RST to GND. An output back to RST makes a shorter cycle."]),
    "ic_ne555": dict(text="NE555", name="NE555 timer", supply=(4.5, 16), pd=100, cat="ics",
                     order=["GND", "TRIG", "OUT", "RST", "CTRL", "THR", "DIS", "VCC"], outs=["OUT", "DIS"], low=["RST"],
                     types={"TRIG": "analog", "CTRL": "analog", "THR": "analog", "DIS": "passive"},
                     desc="Makes pulses and blinking from two resistors and a capacitor (DIP-8).",
                     table=(["RST", "TRIG", "THR", "OUT", "DIS"],
                            [[L, X, X, L, "on (to GND)"], [H, "below 1/3 VCC", X, H, "off"],
                             [H, "above 1/3 VCC", "above 2/3 VCC", L, "on (to GND)"],
                             [H, "above 1/3 VCC", "below 2/3 VCC", "keeps", "keeps"]]),
                     notes=["Blinking (astable): R1 from VCC to DIS, R2 from DIS to THR, THR to TRIG, C from TRIG to GND. "
                            "Frequency = 1.44 / ((R1 + 2 x R2) x C).",
                            "One pulse (monostable): R from VCC to THR and DIS, C from THR to GND, a button from TRIG "
                            "to GND. Length = 1.1 x R x C.",
                            "Wire RST to VCC when you do not use it."]),
    "ic_lm393": dict(text="LM393", name="LM393 dual comparator", supply=(2, 36), pd=300, cat="ics",
                     order=["1OUT", "1INN", "1INP", "GND", "2INP", "2INN", "2OUT", "VCC"], outs=["1OUT", "2OUT"],
                     types={k: "analog" for k in ("1INN", "1INP", "2INP", "2INN")},
                     label={"1INN": "1IN-", "1INP": "1IN+", "2INP": "2IN+", "2INN": "2IN-"},
                     desc="Two voltage comparators (DIP-8). OUT is pulled to GND while IN- is above IN+, and let go "
                          "otherwise.",
                     table=(["Inputs", "OUT"], [["IN+ above IN-", "off (needs a pull-up)"], ["IN+ below IN-", L]]),
                     notes=["The output can only pull down: put about 10 kΩ from OUT to VCC.",
                            "The sensor on IN+, a potentiometer on IN- sets where it switches."]),
    "ic_l293d": dict(text="L293D", name="L293D dual motor driver", supply=(4.5, 7), pd=0, cat="drivers",
                     order=["EN12", "1A", "1Y", "GND", "GND2", "2Y", "2A", "VS", "EN34", "3A", "3Y", "GND3", "GND4",
                            "4Y", "4A", "VCC"],
                     outs=["1Y", "2Y", "3Y", "4Y"], label={"EN12": "EN1,2", "EN34": "EN3,4", "GND2": "GND",
                                                           "GND3": "GND", "GND4": "GND", "VS": "VS (motor)"},
                     types={"VS": "power"},
                     desc="Runs two DC motors both ways, or one stepper (DIP-16). Up to 600 mA for each output.",
                     table=(["EN", "A", "Y"], [[H, H, H], [H, L, L], [L, X, "off"]]),
                     notes=["VCC is 5 V for the chip, VS is the motor supply (4.5 V to 36 V). Join all grounds.",
                            "About 1.4 V is lost inside, so a 6 V supply gives the motor about 3.2 V.",
                            "PWM on EN1,2 or EN3,4 sets the speed."]),
    "ic_uln2003a": dict(text="ULN2003A", name="ULN2003A seven Darlington switches", supply=None, pd=0, cat="drivers",
                        order=["1B", "2B", "3B", "4B", "5B", "6B", "7B", "GND", "COM", "7C", "6C", "5C", "4C", "3C",
                               "2C", "1C"],
                        outs=[], types={**{f"{i}C": "passive" for i in range(1, 8)}, "COM": "passive"},
                        desc="Seven switches to ground for relays, motors and lamps (DIP-16). Up to 500 mA each.",
                        table=(["B", "C"], [[H, "connected to GND"], [L, "off"]]),
                        notes=["It only pulls down: the load goes between the supply and C.",
                               "COM goes to the supply of the load, for the built-in diodes."]),
    "ic_mcp3008": dict(text="MCP3008", name="MCP3008 8-channel ADC", supply=(2.7, 5.5), pd=0, cat="ics",
                       order=[f"CH{i}" for i in range(8)] + ["GND", "CS", "DIN", "DOUT", "CLK", "AGND", "VREF", "VCC"],
                       outs=["DOUT"], low=["CS"],
                       types={**{f"CH{i}": "analog" for i in range(8)}, "CS": "spi", "DIN": "spi", "DOUT": "spi",
                              "CLK": "spi", "VREF": "analog"},
                       label={"GND": "DGND", "VCC": "VDD"},
                       desc="Gives a Raspberry Pi analog inputs: eight channels, 0 to 1023, over SPI (DIP-16).",
                       table=(["Voltage on CH", "Reading"], [["0 V", 0], ["half of VREF", 512], ["VREF", 1023]]),
                       notes=["Wire VDD and VREF to 3.3 V on a Raspberry Pi, AGND and DGND to GND.",
                              "CLK to SCLK, DOUT to MISO, DIN to MOSI, CS to CE0."]),
}

PIN_LABEL = {"QHS": "QH'", "SRCLR": "SRCLR", "SRCLK": "SRCLK", "RCLK": "RCLK"}
IO_NAMES_595_OUT = {"QA", "QB", "QC", "QD", "QE", "QF", "QG", "QH", "QHS"}


def _block_pin(pid, p):
    label = p.get("label", {}).get(pid, pid)
    if pid.startswith("NC"):
        return {"id": pid, "label": "NC", "type": "nc", "direction": "nc"}
    if pid.startswith("GND") or pid == "AGND":
        return {"id": pid, "label": label, "type": "passive", "direction": "ground"}
    if pid == "VCC":
        pin = {"id": pid, "label": label, "type": "power", "direction": "input"}
        lo_hi = p.get("supply", (2, 6))
        pin["input_max_v"] = {6: 7, 7: 7, 16: 18, 36: 36, 5.5: 7}[lo_hi[1]]
        return pin
    kind = p.get("types", {}).get(pid, "digital")
    if pid == "VS":
        return {"id": pid, "label": label, "type": "power", "direction": "input", "input_max_v": 36}
    if kind == "passive" and pid not in p["outs"]:
        return {"id": pid, "label": label, "type": "passive"}
    return {"id": pid, "label": label, "type": kind, "direction": "output" if pid in p["outs"] else "input"}


def _block_info(p, n):
    headers, rows = p["table"]
    supply = p.get("supply", (2, 6))
    notes = []
    if supply:
        notes.append(f"Supply {supply[0]:g} V to {supply[1]:g} V between VCC and GND.")
    if supply == (2, 6):
        notes += [_notes("block")[1], _notes("block")[3]]
        if p.get("low"):
            notes.append("Active LOW: " + ", ".join(p["low"]) + ".")
    return {
        "function": p["desc"],
        "package": f"DIP-{n}",
        "pinout": [{"pin": i + 1, "id": pid, "label": p.get("label", {}).get(pid, pid)}
                   for i, pid in enumerate(p["order"])],
        "truthTable": {"headers": headers, "rows": rows},
        "notes": notes + p.get("notes", []) + [_notes("block")[4]],
    }


def _pin_meta(pid):
    if pid == "VCC":
        return {"id": "VCC", "label": "VCC", "type": "power", "direction": "input"}
    if pid == "GND":
        # `passive`, not `gnd`: a `gnd` pin always drives its net to 0 V, so an unwired or mis-wired
        # GND pin could never be reported (ADR-066 does the same for module pins).
        return {"id": "GND", "label": "GND", "type": "passive", "direction": "ground"}
    out = pid.endswith("Y") or pid in IO_NAMES_595_OUT
    return {"id": pid, "label": PIN_LABEL.get(pid, pid), "type": "digital", "direction": "output" if out else "input"}


def _truth_table(fn):
    if fn in TT_2IN:
        return {"headers": ["A", "B", "Y"], "rows": [list(r) for r in TT_2IN[fn]]}
    if fn in ("not", "schmitt"):
        return {"headers": ["A", "Y"], "rows": [[0, 1], [1, 0]]}
    return {
        "headers": ["OE", "SRCLR", "SRCLK", "RCLK", "Effect"],
        "rows": [
            ["H", "x", "x", "x", "QA..QH high-impedance (off)"],
            ["L", "x", "x", "rising", "latch: QA..QH = shift register"],
            ["x", "L", "x", "x", "shift register cleared (outputs change on the next RCLK)"],
            ["x", "H", "rising", "x", "shift: QA stage = SER, every stage moves one place toward QH"],
        ],
    }


def _notes(fn):
    base = [
        "Supply 2 V to 6 V between VCC and GND; the outputs only work while both are connected.",
        "Input thresholds: LOW below 0.3 x VCC, HIGH above 0.7 x VCC (HC levels). Between them the input keeps its last level.",
        "Outputs drive about 25 mA at a level of about VCC (high) or 0 V (low); propagation delay about 10 ns.",
        "Tie every unused input to GND or VCC; a floating CMOS input is undefined on real hardware.",
        "On a breadboard the chip straddles the centre gap: pin 1 (by the notch) in row e or f at the left, the other row across the gap.",
    ]
    if fn == "schmitt":
        base[1] = ("Schmitt inputs: the output switches low when the input rises past about 0.6 x VCC and high again "
                   "when it falls below about 0.4 x VCC.")
    if fn == "shift595":
        base += [
            "Arduino: shiftOut(dataPin, clockPin, MSBFIRST, value) on SER and SRCLK, then pulse RCLK HIGH then LOW.",
            "Wire OE to GND and SRCLR to VCC for normal use; QH' feeds the next chip's SER to daisy-chain.",
        ]
    return base


def _outline(length):
    half_l, half_w, r = length / 2, BODY_W / 2, 1.0
    pts = [(half_l, -half_w), (half_l, half_w), (-half_l, half_w)]
    # notch: a half circle biting into the -X end, walked from +Y to -Y
    for k in range(9):
        a = math.pi / 2 - k * math.pi / 8
        pts.append((-half_l + r * math.cos(a), r * math.sin(a)))
    pts.append((-half_l, -half_w))
    return pts


def _prism(mb, pts, z0, z1, mat):
    """Extruded polygon (pts CCW in mm, z0..z1 mm) with its own faces on mb."""
    bm = mb.bm
    idx = mb._slot(mat)
    top = [bm.verts.new(Vector((x, y, z1)) * MM) for x, y in pts]
    bot = [bm.verts.new(Vector((x, y, z0)) * MM) for x, y in pts]
    faces = [bm.faces.new(top), bm.faces.new(list(reversed(bot)))]
    n = len(pts)
    for i in range(n):
        j = (i + 1) % n
        faces.append(bm.faces.new([bot[i], bot[j], top[j], top[i]]))
    for f in faces:
        f.material_index = idx
        f.smooth = False
    return faces


def build(part_id="ic_74hc00", tex_dir=None):
    block = BLOCKS.get(part_id)
    p = block or PARTS[part_id]
    order = p["order"]
    n = len(order)
    per_row = n // 2
    length = per_row * PITCH + 0.9
    col = part_collection(part_id)
    root = make_root(part_id, col, skema_class="passive")

    top_z = STANDOFF + BODY_H
    body = MeshBuilder("body")
    _prism(body, _outline(length), STANDOFF, top_z, "M_Plastic_Black")
    bmesh.ops.recalc_face_normals(body.bm, faces=list(body.bm.faces))
    # pin-1 dot, bottom-left corner of the top face
    body.cylinder((-length / 2 + 1.7, -BODY_W / 2 + 1.2, top_z), 0.45, 0.06, "M_Plastic_Grey", segments=12, smooth=False)
    img = label_texture(f"{part_id}_label", length * 0.62, 3.2, [p["text"]], tex_dir, bg="#1b1b1e", fg="#d4d4d4",
                        px=256, size=1.8 if per_row > 4 else 1.3)
    textured(f"M_{part_id}_Label", img, 0.0, 0.5)
    body.decal((length * 0.08, 0.2, top_z + 0.01), (length * 0.62, 3.2), f"M_{part_id}_Label", facing="+z")
    body.build(col, root)

    legs = MeshBuilder("legs")
    pin_pos = {}
    for i, pid in enumerate(order):
        if i < per_row:
            x, y = (i - (per_row - 1) / 2) * PITCH, -ROW_SPACING / 2
        else:
            x, y = ((per_row - 1) / 2 - (i - per_row)) * PITCH, ROW_SPACING / 2
        pin_pos[pid] = (x, y)
        s = 1 if y > 0 else -1
        # shoulder out of the body, then the straight leg down to the tip
        legs.box((x, s * (BODY_W / 2 + 0.2), STANDOFF + 1.5), (0.5, 0.9, 0.25), "M_Metal_Tin")
        legs.box((x, y, (STANDOFF + 1.6 - LEG_BELOW) / 2), (0.5, 0.25, STANDOFF + 1.6 + LEG_BELOW), "M_Metal_Tin")
    legs.build(col, root)

    for pid, (x, y) in pin_pos.items():
        make_pin(pid, root, col, (x, y, -LEG_BELOW), direction="down")

    if block:
        props = {}
        if p.get("supply", True):
            props["vcc_range"] = list(p.get("supply", (2, 6)))
        if p.get("pd", 10):
            props["t_pd_ns"] = p.get("pd", 10)
        return root, dict(category=p.get("cat") or "ics", name=p["name"], budget="passive",
                          pins=[_block_pin(pid, p) for pid in order], fidelity="logic-level", description=p["desc"],
                          info=_block_info(p, n), properties=props)

    fn = p["fn"]
    pins = [_pin_meta(pid) for pid in order]
    info = {
        "function": p["desc"],
        "package": f"DIP-{n}",
        "pinout": [{"pin": i + 1, "id": pid, "label": PIN_LABEL.get(pid, pid)} for i, pid in enumerate(order)],
        "truthTable": _truth_table(fn),
        "notes": _notes(fn),
    }
    meta = dict(category="ics", name=p["name"], budget="passive", pins=pins, fidelity="logic-level",
                description=p["desc"], info=info,
                properties={"vcc_range": [2, 6], "t_pd_ns": 10})
    return root, meta
