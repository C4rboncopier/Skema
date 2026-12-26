# 3D models of parts

Build every scripted part with `blender -b --factory-startup -P tools/blender/build_family.py -- all`
(see `tools/blender/README.md`).

## The standard every model must pass

`tools/blender/skema_parts/validate.py` checks all of this.

**Scale and axes.** 1 Blender unit = 1 metre, real size. Model Z-up in Blender; the glTF exporter
writes Y-up. Root origin at the **seating plane centre**: for through-hole parts the point where the
body meets the breadboard (legs go below), for boards/modules the PCB underside centre. Apply all
transforms before export. (In three.js set camera `near` ≈ 0.001 m because parts are small.)

**Node names** (exported as glTF nodes; extra data as Blender custom properties → glTF `extras`):

| Prefix | What | Custom properties |
|---|---|---|
| `part_<id>` | Root empty, one per file | `skema_part: <id>`, `skema_version: 1` |
| `pin_<pinId>` | Empty at the **contact point** (leg tip / header hole top). +Z in Blender (→ +Y) points the way a wire leaves. `pinId` = the id in `part.json` | `pitch_mm` on header rows |
| `ctrl_<name>` | Mesh the **user** moves; origin at the pivot | `skema_ctrl: press / rotate / slide / toggle`, `axis: x/y/z`, `min`, `max` (mm or degrees), `detents` |
| `anim_<name>` | Mesh the **simulation** moves; origin at the pivot | `skema_anim: rotate / translate`, `axis`, `min`, `max` |
| `light_<name>` | Mesh that glows; material `M_Emit_<name>` with emission black by default | `channel: r/g/b/single` |
| `screen` | Display surface, UVs 0–1 filling the active area | `resolution: 128x64`, `kind: oled / lcd_char` |
| `sense_<name>` | Empty at the sensing origin; +Z = facing direction | `kind: ultrasonic / pir / light / ir / temp`, `fov_deg`, `range_m` |
| `col_<name>` | Optional simple box/convex mesh for picking and Rapier; hidden in the app | — |
| `mount_<name>` | Optional empty for screw holes / where the part sits on a wall | — |

Interactive examples: button cap `ctrl_cap` press 0.3 mm on −Z; potentiometer `ctrl_knob` rotate Z
0–270°; slide switch `ctrl_slider` slide 1.5 mm; servo `anim_horn` rotate Z 0–180°; DC motor
`anim_shaft` rotate Z continuous; solenoid `anim_bolt` translate; relay `light_status` + optional
`anim_armature`; LED `light_die`; RGB LED `light_r`/`light_g`/`light_b`; boards `light_power`,
`light_l13`, `light_tx`, `light_rx`; HC-SR04 `sense_beam`; PIR `sense_cone` + `ctrl_sensitivity`,
`ctrl_delay` trim pots.

**Breadboard pins:** 830 empties is too many. The breadboard GLB has corner anchors `pin_a1`, `pin_j63`,
rail anchors, and `extras.grid` (rows, columns, 2.54 mm pitch, which holes share a strip); the app
generates the hole positions and the net strips from that. Holes are a texture/normal map, not geometry.

**Materials.** PBR (Principled BSDF → glTF metallic-roughness). Shared names from
`tools/blender/materials.blend` so the app can recolour or instance them: `M_PCB_Blue`, `M_PCB_Green`,
`M_PCB_Black`, `M_PCB_Purple`, `M_Metal_Tin`, `M_Metal_Gold`, `M_Metal_Steel`, `M_Plastic_Black`,
`M_Plastic_White`, `M_Plastic_Blue`, `M_Breadboard`, `M_Glass`, `M_Rubber`. Max one texture atlas per
part (base colour + optional normal/ORM).

**Budgets** (triangles after export; the validator fails over the limit):

| Class | Triangles | Texture |
|---|---|---|
| Passive / tiny (resistor, LED, diode, cap, button, header end) | ≤ 1,500 | none or 256 |
| Module / sensor / motor / display | ≤ 8,000 | ≤ 1024 |
| Small board (Nano, Pro Mini, Pico, ESP32, NodeMCU, ESP-01) | ≤ 20,000 | ≤ 2048 |
| Large board (Uno, Mega, Pi 4/5) | ≤ 40,000 | ≤ 2048 |
| Breadboard | ≤ 6,000 | ≤ 2048 |

Bevels: one segment on visible edges, none on hidden ones. No subdivision modifiers left on.

**Export.** glTF Binary (`.glb`), selection = the part's collection, +Y up, apply modifiers, custom
properties ON, materials ON, cameras/lights OFF, animations OFF (the app animates `ctrl_`/`anim_` nodes).
No Draco from Blender: the repo pipeline runs `gltf-transform` (dedup, weld, meshopt, texture resize,
KTX2 later). Output goes to
`packages/parts/src/<category>/<id>/model.glb` plus a `thumbnail.png` (512 px) for the palette.

## Steps

1. **Spec.** Find the part's datasheet / mechanical drawing; note real dimensions, pin list (ids must
   match `part.json`), interactive and animated parts, sensing direction.
2. **Open Blender.** Start from `tools/blender/materials.blend` so shared `M_*` materials exist.
   Units: metric, scale 1.0, metres. One collection per part named `<part-id>`.
3. **Build.**
   - Family part: run `tools/blender/skema_parts/<family>.py` with parameters; never hand-edit the output, change the script.
   - Module: `module_pcb` + `pin_header`, then script/model the top features.
   - Board: outline from drawing, components from family scripts, silkscreen as texture, no logos.
4. **Root and origin.** Root empty `part_<id>` at the seating-plane centre; all meshes parented to it;
   apply transforms (Ctrl+A → All Transforms) on children.
5. **Pins.** One empty `pin_<pinId>` per pin at the contact point, +Z pointing where the wire leaves.
   Breadboard: corner/rail anchors + `grid` custom property instead of every hole.
6. **Controls, animation, lights, screens, sensors.** Name and set custom properties exactly as in the
   table above (`ctrl_`, `anim_`, `light_` + `M_Emit_*`, `screen`, `sense_`, `col_`). Origin of each
   moving mesh = its pivot. Test by rotating/moving it in Blender, then reset to rest pose.
7. **Validate** with `tools/blender/validate_part.py` (via MCP or `blender -b file.blend -P ...`):
   one root, every `part.json` pin has an empty, triangle count within budget for its class, no
   unapplied scale, no modifiers left that change topology unexpectedly, all materials PBR, textures ≤ limit.
   Fix every failure before export.
8. **Export** with `tools/blender/export_part.py`: GLB, +Y up, custom properties on, modifiers applied,
   only the part's collection → `packages/parts/src/<category>/<id>/model.glb`. Then run the repo's
   `gltf-transform` step (meshopt). Render `thumbnail.png` (512 px, three-quarter view, transparent bg).
9. **Source.** Hand-modelled parts: save `.blend` to `assets-src/<category>/<id>.blend` (Git LFS).
   Third-party geometry: add the source, author and licence to `assets/third-party/CREDITS.md`.
10. **Check in the app:** place the part, wire every pin, click its controls, and run a sketch that drives
    its lights and movement.

Blender's Z-up becomes Y-up on export, so don't rotate the model yourself. Custom properties only export when
"Custom Properties" is ticked. Empties export as nodes without a mesh, which is what the app reads for pins.
