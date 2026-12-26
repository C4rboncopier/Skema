# How Skema fits together

A short tour for contributors.

Skema is a desktop app. The screens are a Vue app inside a [Tauri](https://tauri.app) window, and a small Rust part does what a web page
can't: files, compilers, USB. The simulation runs on the user's computer. There is a server (Supabase) only for accounts, cloud saves,
share links and the marketplace, and the app works without it.

## From a click to a blinking LED

```
screens (Vue) ──command──▶ project-api ──▶ the project (project-format)
                                              │ Run
                                              ▼
Rust: arduino-cli ──compiled code──▶ simulation worker ──pins, serial, network──▶ screens and 3D view
                                     sim-core + emulators + part behaviours
```

1. Placing a part or a wire is a **command** in `packages/project-api`. It changes the project and can be undone. AI apps connected over
   MCP use the same commands.
2. **Compile** sends the sketch to `arduino-cli` through Rust. Nothing is compiled in the cloud. Raspberry Pi boards run Python and skip
   this step.
3. **Run** starts the simulation in a Web Worker. An emulator runs the compiled code, `sim-core` works out the voltages and passes events
   on, and each part has a behaviour that reads and drives its pins.
4. The worker sends the results back, and the 3D view and the panels show them.

Pieces that are screwed onto motors move during a run. `packages/parts/src/mechanics.ts` works out where they are, and where a
steel disc is that a magnet carries. The worker sends these places with its results; the project itself does not change. Their wires are laid
out once, as the project stands; `packages/scene/src/wireMotion.ts` bends them after the parts.

There is one virtual clock. The simulation never asks for the real time, so a run with the same seed gives the same result.

## Where to look

| You want to change | Look in |
| --- | --- |
| Screens, menus, dialogs | `apps/desktop/src/components` (the frame is in `shell`), with their state in `stores` |
| Live map and timeline | `apps/desktop/src/services/map` (stations, lines, layout, recording), `components/map`, `stores/systemMap.ts` |
| Build it for real | `apps/desktop/src/services/build`, `components/build` |
| AI services: a new one, its key, its format | `apps/desktop/src/services/ai/services.ts` and `chatFormat.ts`, `apps/desktop/src-tauri/src/commands/ai.rs` |
| The 3D view | `packages/scene` |
| A part: pins, model, behaviour | `packages/parts` |
| Pieces on motors, a magnet and its disc | `packages/parts/src/mechanics.ts`, `packages/parts/src/mounting.ts` |
| Voltages, network, time | `packages/sim-core` |
| How a board runs code | `packages/emulators`, `packages/esp32-hal` |
| How a project becomes a running simulation | `apps/desktop/src/sim` |
| The project file | `packages/project-format` |
| Commands and the AI connection | `packages/project-api`, `apps/desktop/src-tauri/mcp-link` |
| Files, compilers, USB | `apps/desktop/src-tauri/src/commands` |
| Accounts, cloud, marketplace rules | `supabase/migrations`, `apps/desktop/src/services/cloud` and `services/market` |
| The page behind a share link | `apps/share-page` |
| The website | `apps/website`: `index.html` has the words, `src/fill.ts` writes the facts from the app into it, `src/data` is recorded from the app by its tests. The manual (`manual/`, `src/manualText.ts`) uses the help texts of the app (`apps/desktop/src/services/helpTopics.ts`) |

## Older references

Comments that cite `ADR-…` or a numbered step point to the decision log this code started with. It is in the Git history:
`git show "3265972d:vault/04 Memory/Decisions.md"`.
