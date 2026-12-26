# Skema

Build a whole IoT system in a 3D room before you buy any hardware: boards running real firmware, sensors, Wi-Fi, an
MQTT broker and a dashboard. It is made for computer engineering students, and for teachers, hobbyists and
engineers. It is a desktop app for Windows that works with no account and no internet. It is free and open source.

## Download

Get the installer for Windows 10 and 11 at **[getskema.vercel.app](https://getskema.vercel.app)**, or from the
[releases](https://github.com/C4rboncopier/Skema/releases). It is not signed yet, so Windows may show a warning: choose
**More info**, then **Run anyway**.

## What it does

- **Live map.** Every sensor, board, broker and dashboard as a line map that moves with the simulation: values, messages
  and the exact link that broke.
- **Timeline.** Pins, serial lines and messages on one time axis. Drag back to see what happened just before a fault.
- **Real firmware.** Arduino and Pico sketches run as compiled code; ESP boards and Raspberry Pi run your C++ and Python.
- **A room with physics that matters.** Light, temperature, water, fire, people and moving objects that sensors react to.
- **A network.** Wi-Fi, an MQTT broker, web requests, outages you can cause, and a dashboard.
- **Build it for real.** A parts list and a wire-by-wire checklist made from your project.
- **Your own AI.** Claude, OpenAI, Gemini, Ollama on your computer and others, with your own key. AI apps can connect over MCP.

What comes next is in the [roadmap](docs/roadmap.md); the look is described in [DESIGN.md](DESIGN.md).

## Develop

New here? [CONTRIBUTING.md](CONTRIBUTING.md) explains the whole way from cloning to a pull request.

You need Node 22 or newer, Rust (via [rustup](https://rustup.rs)), Git LFS, and the
[Tauri prerequisites](https://tauri.app/start/prerequisites/). Skema is built and tested on Windows.

```sh
git lfs install
npm install
node apps/desktop/scripts/prefetch-toolchains.mjs   # once: arduino-cli and the AVR compiler
npm run dev        # opens the desktop app (tauri dev)
npm run dev:web    # the UI alone in a browser, with a mock platform
npm test           # Vitest across all packages
npm run lint
npm run typecheck
npm run build      # unsigned installer in apps/desktop/src-tauri/target/release/bundle
```

### Run it with Docker

You only need [Docker](https://docs.docker.com/get-started/get-docker/) (Compose 2.22 or newer) and Git LFS:
no Node, Rust or system libraries. After cloning, run `git lfs install` and `git lfs pull` once, or the 3D models are
missing.

| What | Command | Open |
| --- | --- | --- |
| The UI alone, with a mock platform | `docker compose up --build --watch` | <http://localhost:1420> |
| The whole desktop app | `docker compose up --build --watch desktop` | <http://localhost:6080/vnc.html?autoconnect=1&resize=scale> |

- With `--watch`, files you save are copied into the container and the app reloads.
- Use the UI alone for most work: it is fast and uses your graphics card. It does not compile sketches; `npm run dev:web`
  behaves the same way.
- The desktop app runs on a virtual screen that you see in the browser. It compiles Arduino sketches. The first start
  builds the Rust side and takes several minutes. The 3D view is slow because it has no graphics card, there is no sound,
  and USB boards and browser sign-in do not work. For those, install the tools above.
- Tests: `docker compose run --rm --build ui npm test` (also `npm run lint` and `npm run typecheck`).
- Supabase keys are optional: put them in `.env` (see [.env.example](.env.example)).
- `docker compose --profile desktop down` stops everything. Add `--volumes` to also delete the Rust build and the projects saved in the
  container.

Installers are not built with Docker; GitHub Actions does that.

## Layout

```
apps/desktop/          Vue 3 + Vite app; src-tauri/ is the Tauri (Rust) shell
apps/website/          the landing page and the manual, static
packages/              ui, scene, sim-core, emulators, parts, project-format, project-api, supabase-client
supabase/              local Supabase config, migrations and Edge Functions
assets-src/            Blender sources of the 3D parts (Git LFS)
tools/blender/         the pipeline that builds parts into packages/parts
docs/                  architecture, guides, roadmap, plans and checks
skills/                skills for AI apps that build circuits in Skema over MCP
```

How it fits together: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). AI agents: start with [AGENTS.md](AGENTS.md).

AI apps connected to Skema (Claude, Codex, Cursor, ...): read
[skills/skema-circuit-builder/SKILL.md](skills/skema-circuit-builder/SKILL.md) before building a
circuit. The MCP server serves the same text as the `get_building_guide` tool.

## Licence

Skema is free software under the [GNU General Public License, version 3 only](LICENSE) (GPL-3.0-only). It
comes with no warranty.
