# Skema 0.2: its own interface

Date: 2026-12-26. Asked for by the owner: an interface that does not resemble the app it was forked from, `.skema` files only, no leftover references to that app, the known faults fixed, and features of its own. Look and layout: [DESIGN.md](../../DESIGN.md).

**Rules for every task:** a failing test first where there is behaviour to test; lint, format, types and tests pass before each commit; every function that works today still works and can still be reached; works offline with no account; nothing is published.

## 1. Names and files

- Rename every remaining old name in source, styles, firmware layer, tools, database files and prebuilt test firmware. Old and new names have the same length, so compiled files are patched in place (Intel HEX checksums recomputed).
- Project files are `.skema`, custom parts `.skemapart`. The old extensions are no longer opened, listed or registered. The broker is `broker.skema.local`, the mock server `api.skema.local`.
- The outside manual is replaced by help pages inside the app.
- `vault/`, the research report and the baseline records leave the tree; they stay in git history. What is still needed (parts list, stages) moves to `docs/roadmap.md`.
- **Kept, because the licence requires it:** `LICENSE`, one origin statement in `NOTICE.md`, copyright lines in source files, and the commit history.

## 2. Faults

Speed menu acts while running. No redraw when nothing changes. Zone handles keep a sensible size on screen. Buttons without a hover change. Nothing cut off at 1280 × 720.

## 3. Layout (DESIGN.md, "Layout")

| Before | Now |
|---|---|
| Icon rail on the left with four panels | No rail. "Add a part" floats on the scene and opens a drawer |
| Run controls in the top bar | Run dock on the scene: run, pause, step, clock, speed, tools |
| Inspector on the right, tabs at the bottom | One side panel that follows the selection: code, serial, pins, properties, terminal, camera |
| World and Scene panels | "Room" view: conditions, objects, water and fire |
| Network panel and packet tab | Broker station on the map, and the Messages strip |
| Bottom panel of tabs | Live map, with Timeline, Messages, Plot and Checks beside it |
| Status bar | Gone. Its facts move to where they matter |

Icons: a set of Skema's own, drawn like the map: 45° lines and stations.

## 4. New features

1. **Live map** (DESIGN.md, "The live map").
2. **Timeline and rewind:** pin levels, serial lines and messages recorded on one time axis; dragging the marker shows the map as it was at that moment.
3. **Build it for real:** a parts list with quantities and a wire-by-wire checklist made from the project; each step lights its wire in 3D; can be saved as CSV or a printable page.
4. **Bring your own AI:** Ollama and other local servers, OpenAI, Gemini, OpenRouter, Groq, Mistral, DeepSeek or any compatible server, beside Claude. Keys stay in the system keychain.

## 5. Proof

Every feature row that worked before is run again in the built app; contrast check in both themes; screens at 1280 × 720 and 1920 × 1080; idle processor use measured; installer installed, run and removed. One review of the whole branch at the end.
