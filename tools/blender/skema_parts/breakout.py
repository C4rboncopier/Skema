"""Small helpers shared by the sensor, input and output modules added in 0.4.0.

Every module is a PCB on the same 2.5 mm header spacer as the older ones (module.py), pins down on the
0.1" grid, so it plugs into a breadboard the same way.
"""
from .common import PITCH, MeshBuilder, make_empty, make_root, part_collection
from .materials import _hex
from .module import Silk, header_down, header_down_y, pcb, pin_meta, pins

FG = "#f4f4f0"


def tint(material, color):
    """The colour a lamp has while it is off (a dark version of its light)."""
    material.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = _hex(color)


def sense(col, root, name, loc, rot=(0, 0, 0), **props):
    e = make_empty(f"sense_{name}", root, col, loc, rot)
    for k, v in props.items():
        e[k] = v
    return e


def spot(x, y, z, w, d=None):
    """Where a control is on the model: Blender mm (z up) to the app's metres (y up)."""
    return {"position": [round(x / 1000, 5), round(z / 1000, 5), round(-y / 1000, 5)], "sizeMm": [w, d or w],
            "rotationDeg": 0}


def slider(cid, label, lo, hi, start, unit="", step=1, spring=False, at=None):
    c = {"kind": "slider", "id": cid, "label": label, "min": lo, "max": hi, "step": step, "start": start,
         "springBack": spring, "action": {"kind": "script"}}
    if unit:
        c["unit"] = unit
    if at:
        c["spot"] = at
    return c


def press(cid, label, pins=None, at=None, kind="button"):
    c = {"kind": kind, "id": cid, "label": label,
         "action": {"kind": "connect_pins", "pins": pins} if pins else {"kind": "script"}}
    if kind == "switch":
        c["start"] = False
    if at:
        c["spot"] = at
    return c


class Breakout:
    """A PCB w x d with one header row. `side`: "-x" (row along Y at the left edge) or "-y" (row along X
    at the front edge). Labels are printed next to the pins, the title in the middle of `title_at`."""

    def __init__(self, part_id, w, d, spec, mask, tex_dir, title="", title_at=(0, 0), title_size=1.1, side="-x",
                 cls="sensor", holes=(), label_size=0.9, gap=None, decorate=None, px=512):
        self.col = part_collection(part_id)
        self.root = make_root(part_id, self.col, skema_class=cls)
        self.id, self.w, self.d, self.spec, self.tex = part_id, w, d, spec, tex_dir
        n = len(spec)
        silk = Silk(w, d, mask)
        labels = [s[3] if len(s) > 3 else s[0] for s in spec]
        if side == "-x":
            self.hx = -w / 2 + 1.8
            ys = [((n - 1) / 2 - i) * PITCH for i in range(n)]
            for lb, y in zip(labels, ys):
                silk.pad(self.hx, y)
                silk.text(self.hx + (gap or 2.0), y, lb, label_size, align="LEFT")
        else:
            self.hy = -d / 2 + 1.8
            xs = [(i - (n - 1) / 2) * PITCH for i in range(n)]
            for lb, x in zip(labels, xs):
                silk.pad(x, self.hy)
                silk.text(x, self.hy + (gap or 2.6), lb, label_size, rot=90)
        for (x, y, r) in holes:
            silk.hole(x, y, r)
        if title:
            silk.text(*title_at, title, title_size)
        if decorate:
            decorate(silk)
        self.top = pcb(self.col, self.root, part_id, w, d, silk, tex_dir, px=px)
        self.mb = MeshBuilder("components")
        self.contacts = header_down_y(self.mb, self.hx, ys) if side == "-x" else header_down(self.mb, xs, self.hy)

    def done(self, **meta):
        self.mb.build(self.col, self.root)
        pins(self.col, self.root, [s[0] for s in self.spec], self.contacts)
        out = dict(category="sensors", budget="module", fidelity="behavioural", pins=pin_meta(self.spec))
        out.update(meta)
        return self.root, out
