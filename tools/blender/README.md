# Skema Blender pipeline

Generates the 3D part models (GLB) to the standard in `docs/guides/3d-models.md`.
Tested with Blender 5.3.0 (Windows, headless).

```
blender -b --factory-startup -P tools/blender/build_family.py -- all
blender -b --factory-startup -P tools/blender/build_family.py -- led_5mm uno --no-thumb
blender -b --factory-startup -P tools/blender/build_family.py -- --list
blender -b --factory-startup -P tools/blender/build_materials.py
```

On Windows the binary is `C:\Program Files\Blender Foundation\Blender 5.3\blender.exe`.
A full build of all parts with thumbnails takes about a minute on CPU (Cycles).

## What a build does, per part

1. Generate the model from its family script (never hand-edit generated parts; change the script).
2. Validate (`skema_parts/validate.py`): one `part_<id>` root, every object under it, pins match
   `part.json`, triangle and texture budgets, no unapplied scale or modifiers, Principled BSDF only,
   `light_` meshes use dark `M_Emit_*`, `ctrl_`/`anim_` have their properties, no degenerate faces.
3. Save the source `.blend` to `assets-src/<category>/<id>.blend` (Git LFS).
4. Export `packages/parts/src/<category>/<id>/model.glb` (+Y up, custom properties as extras).
5. Render `thumbnail.png` (512 px, transparent) and write/refresh `part.json` (pins are regenerated,
   other fields you edit by hand are kept).

Results go to `assets-src/build_report.json`; the command exits with 1 if any part fails.

## Files

| File | What |
|---|---|
| `build_family.py` | CLI + registry of parts (a new variant is one line in `REGISTRY`) |
| `build_materials.py` | writes `materials.blend` from `skema_parts/materials.py` |
| `contact_sheet.py` | combines preview PNGs into one review image |
| `skema_parts/common.py` | units (mm helpers, metres in data), `MeshBuilder`, root/pin empties |
| `skema_parts/materials.py` | shared `M_*` materials (source of truth), `M_Emit_*`, textured materials |
| `skema_parts/texture2d.py` | draws flat textures (silkscreen, breadboard holes) by rendering a 2D layout |
| `skema_parts/pin_header.py` | male/female 2.54 mm headers |
| `skema_parts/radial_led.py` | LED 3 mm / 5 mm |
| `skema_parts/axial_lead.py` | resistor ¼ W (UV strip `bands` for runtime colour bands) |
| `skema_parts/tact_switch.py` | push button 6×6 / 12×12 (`ctrl_cap`) |
| `skema_parts/breadboard.py` | breadboard 830 / 400 / 170 (`grid` extras, anchors only) |
| `skema_parts/boards/uno.py` | Uno R3-compatible board (no logos) |
| `skema_parts/pot.py` | rotary pot (`ctrl_knob`) and trimmer (`ctrl_screw`) |
| `skema_parts/to_package.py` | TO-92 and TO-220 parts with printed numbers |
| `skema_parts/capacitor.py` | ceramic disc and electrolytic cans (wrapped sleeve texture) |
| `skema_parts/wire_end.py` | jumper ends (male, female, bent lead) with `mount_wire` |
| `skema_parts/module.py` | module_pcb family: PCB + silkscreen decal, headers, side pins, SMD LEDs, chips, trimmers |
| `skema_parts/sensors.py` | DHT11/22, LDR + module, soil probe + module, PIR, HC-SR04 |
| `skema_parts/actuators.py` | relay, servo, buzzers, pump, fan |
| `skema_parts/displays.py` | OLED 0.96" (`screen`), NeoPixel single/stick/ring/strip |
| `skema_parts/boards/devboards.py` | `Board` helper + ESP32 DevKit, ESP8266 dev, ESP-01, Pico / Pico W, Nano, Pro Mini |
| `skema_parts/boards/mega.py` | Mega 2560-compatible (Uno layout + extra headers) |
| `skema_parts/char_displays.py` | LCD 1602 (bare, I2C backpack), 7-segment 1-digit and TM1637 4-digit |
| `skema_parts/inputs.py` | 4x4 keypad, TTP223, slide/toggle/DIP switches, 21-key IR remote |
| `skema_parts/sensors_more.py` | RC522 + card + fob, IR obstacle, IR receiver, MQ-135 |
| `skema_parts/motors.py` | 130 motor, TT motor + wheel, L298N, solenoid lock |
| `skema_parts/power.py` | MB102, LM2596, 9 V, 2xAA, 18650 |
| `skema_parts/boards/pi.py` | Pi 4 B and Pi 5 compatible Linux boards (40-pin header up) |
| `skema_parts/validate.py`, `export.py` | asset-standard checks, GLB export, thumbnails |

## Conventions the app relies on

- **Metals are metallic 0.4, not 1.0.** The app lights scenes with lamps only (no environment map), and a fully metallic surface with nothing to reflect renders near-black. Ports, shields, heat spreaders and pins use the 0.4 library metals so they read as silver / gold in the app.

- Metres, real size. Root origin: seating plane (through-hole parts: board surface, legs below;
  boards and breadboards: underside centre).
- `pin_<id>` empties at the contact point. Header/breadboard holes point up (+Z → glTF +Y). Legs of
  through-hole parts point down (rotated 180° about X), tips 6 mm below the seating plane.
- `ctrl_*` extras: `skema_ctrl`, `axis`, `min`, `max`. **`axis` is in Blender's frame** (z = up), so the
  app maps Blender z → glTF y and Blender y → glTF −z. Units: mm for press/slide, degrees for rotate.
- `light_*` meshes use `M_Emit_<name>` with emission strength 0; the lit colour is in the material's
  `skema_lit_color` and in the emission colour.
- Breadboard `grid` extra is a JSON string, already in the glTF frame (metres): `column_x`, `row_z`,
  `hole_top_y`, `strips`, `rails[]`.
- Resistor `body` mesh: UV layer `bands` (u along the body), extras `band_u`, `band_width_u`.
