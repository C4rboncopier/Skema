# Skema design

The rules for how Skema looks and behaves. Chosen on 2026-12-25: direction 3, "Line map". Mockup: `docs/design/line-map/` (`map.html?theme=light` or `dark`).

## The idea

An IoT system is a network of lines between stations, so Skema draws it like a metro map. A signal has one colour wherever it appears: on the wire in 3D, on the pin in the side panel, and on the live map. Everything else is ink and paper, so colour always means a signal or a state.

## Colour

| Token | Light | Dark | Use |
|---|---|---|---|
| `app` | `#f4f5f8` | `#14161f` | Window and scene background |
| `panel` | `#ffffff` | `#1c1f2b` | Bars, panels, menus |
| `raised` | `#eceef4` | `#292d3c` | Hover, chosen tab, current code line |
| `rule` | `#dde0ea` | `#303548` | Dividers between docked areas |
| `edge` | `#7a8197` | `#737a91` | Borders of inputs and switches |
| `text` | `#171a26` | `#f1f2f7` | Text |
| `mute` | `#5a6075` | `#a4aabd` | Second-level text, idle icons |
| `ink` | `#171a26` | `#f1f2f7` | Main button, chosen view, stations |
| `on-ink` | `#ffffff` | `#14161f` | Text on `ink` |
| `selection` | `#2f7fee` | `#2f7fee` | Outline of the selected part or wire, in 3D and on the breadboard |

### Signal colours

`line` is for wires, map lines and pin rings. `text` is for words and code on a panel.

| Signal | Light line | Light text | Dark line | Dark text |
|---|---|---|---|---|
| Power (3.3 V, 5 V, battery) | `#de2f35` | `#c4262c` | `#ff6266` | `#ff9a9c` |
| Ground | `#5a6075` | `#5a6075` | `#a4aabd` | `#a4aabd` |
| Output: the board drives it | `#c77400` | `#8f4a00` | `#ffb02e` | `#ffb02e` |
| Input: the board reads it | `#008f8f` | `#007272` | `#22c7bd` | `#22c7bd` |
| Bus (serial, I2C, SPI) | `#7c3aed` | `#6d2fd6` | `#a78bff` | `#b7a1ff` |
| Network (Wi-Fi, MQTT, HTTP) | `#1767e0` | `#1259c7` | `#5aa2ff` | `#8dbdff` |

A new wire takes the colour of its signal. If the person recolours it, the pin and the map follow.

A black wire cannot be seen on the dark background, so there it is drawn in grey `#8a91a8`. The project keeps the real colour.

### States

| State | Light | Dark | Always shown with |
|---|---|---|---|
| Running, passed | `#0a6b48` | `#56d6a4` | A word |
| Warning | `#8f4a00` | `#ffb02e` | An icon and a sentence |
| Error | `#c4262c` | `#ff9a9c` | An icon and a sentence |
| Focus ring | `#1767e0` | `#5aa2ff` | 2 px, 2 px gap |

Rules:

- Text has at least 4.5:1 contrast on `app`, `panel` and `raised`. Lines, rings and input borders have at least 3:1.
- Colour never carries meaning alone. Every line has a label.
- No gradients, no glass, no coloured side stripes, no glow.

## Type

- **Hanken Grotesk** for the interface, **JetBrains Mono** for code, serial output and nothing else. Both ship inside the app.
- Numbers that change use `tabular-nums`, so they do not jump.

| Size / line | Weight | Use |
|---|---|---|
| 22 / 28 | 750 | Live values on the map |
| 19 / 24 | 700 | Name of the selected part |
| 16 / 22 | 650 | Clock, dialog titles |
| 13.5 / 19 | 550 | Buttons, tabs, list items |
| 13.5 / 19 | 450 | Body |
| 12 / 17 | 450 | Smallest text allowed |
| 12 / 21 mono | 400 | Code |

Sentence case everywhere. No capitals for labels, no small label above a heading.

## Space and shape

- Spacing steps: 4, 8, 12, 16, 24, 32 px.
- Controls are 32 px high, 40 px in the run dock.
- Radius: buttons, tabs and search are full pills; floating panels and dialogs 16; menus 12; rows inside them 10; docked areas 0.
- Shadows only on things that float over the scene. Light: `0 4px 14px -4px rgb(10 14 40 / .25)`. Dark: the same at `.5`.

## Layout

```
+----------------------------------------------+
| Logo  Project          3D Breadboard ...     |  56 px
+-------------------------------+--------------+
| Add a part                    | Selected     |
|            3D scene           | part: pins,  |
|          [ run dock ]         | code, serial |
+-------------------------------+              |
| Live map                      |        372px |
+-------------------------------+--------------+
```

- The scene is the largest area. The live map is 32% of the height, 210 to 292 px, and can be folded to one 40 px row.
- Run, pause, step, clock and speed sit together in the run dock, never in the top bar.
- One side panel. It follows the selection; it is not a stack of boxes.
- Everything fits at 1280 × 720 with nothing cut off or covered.
- Hints appear the first time only, next to the thing they explain.

## The live map

The map shows the whole system and is always in step with the simulation.

- **Stations** are parts: sensors and outputs, boards, then broker, services and dashboard, from left to right. The selected one is filled. Selecting on the map selects in 3D, and the reverse.
- **Lines** are connections, one per signal, bending only at 45°. Power and ground are hidden until asked for. Wires through a breadboard are drawn as one line.
- **Under a station** is its live value: 42 cm, On, the code line it is on, the topic name.
- **A pulse on a line is a real message** at the time it was sent. It is never decoration. Above ten a second, the line shows the rate instead.
- **Faults show where they are:** a break in the line at the failed link, with one sentence saying why.
- **Big projects:** boards with their parts fold into one station; the map pans, zooms and has "Fit".
- **Not running:** the lines stay, values are blank. **Empty project:** "Add a board to start your map."
- It can be used by keyboard, and a screen reader gets the same content as a list.

## Motion

- 120 ms for hover and press, 180 ms for panels, ease-out. Nothing bounces.
- With "reduce motion" on, pulses become a short highlight at the receiving station and panels switch at once.

## Icons and logo

- Our own icons (`apps/desktop/src/icons`), drawn like the map: straight runs, 45° bends, round stations. 1.75 px stroke, 17 px. Icon-only buttons have a name and a tooltip.
- The logo is two lines, power red and network blue, meeting at one station to form an S. Source: `apps/desktop/src-tauri/icons/app-icon.svg`. It keeps its own colours and is never drawn in one colour or on a coloured ground.

## Words

Plain verbs, short sentences. Buttons say what happens: "Upload to board". Errors say what went wrong and what to do.

## Website

One page and a manual (`apps/website`) with the same colours, font and icons. They show the product at work instead of
describing it.

- The logo's two lines run down the page. Every section is a station on them; the coloured part is what you have passed.
- What moves is real: the arm, its code and its messages are a recording of the Robot arm project, and the live map says
  what the simulator did with that line cut. A pulse is a recorded message or something the visitor did.
- The background is a grid of small dots, like a breadboard. The dots near the pointer grow a little. No lines or shapes
  behind text.
- 3D is there to be used: turn the room, send the visitor somewhere, move the parts along. Each scene draws only while it is in
  view.
- Pictures of the app are flat, so they can be read.
- What moves by itself (the parts, the visitor) stops for a hand and has a pause or a control.
- Nothing crosses the red and blue line; a figure stands beside it.
- One opening scene. Page movements take 400 to 900 ms, ease-out, and follow scrolling where they can.
- Headlines are up to 92 px. Text stays at 12 px or more and 4.5:1.
- Without 3D, scripts or motion the page still has all its text, pictures of the arm, the room and the app, and the download.
- Nothing is loaded from another site: no cookies, no tracking.

## What lands when

- **0.1:** name, logo, type and these colours.
- **0.2:** this layout, the live map, the timeline and the build guide.
- **Later:** every remaining dialog and form drawn again to these rules. [The roadmap](docs/roadmap.md) says when.
