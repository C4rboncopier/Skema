# AGENTS.md: start here

This file is for any AI coding agent (Claude Code, Codex, Cursor, Gemini CLI, Aider, ...) working on **Skema**.

Skema is a 3D IoT simulator for computer engineering students, teachers, hobbyists and engineers: build a whole IoT
system (many boards running real firmware, sensors in a simulated room, a network, an MQTT broker and a dashboard)
in a 3D scene before buying hardware. It ships as a
**desktop app only** (Windows, macOS, Linux).

## Read in this order

1. `docs/roadmap.md`: what Skema is becoming, stage by stage.
2. The newest file in `docs/plans/`: the current work. `git log` shows what is done.
3. `DESIGN.md`: colours, type, layout, icons and words. Follow it for every screen.
4. `docs/ARCHITECTURE.md`: how the code fits together.
5. `docs/checks/features.md`: everything the app can do. A change may move a feature, never lose it.
6. `docs/guides/`: how to add a part, make a 3D model, and set up a release.

## Stack

- Tauri 2 (Rust) + Vue 3 + Vite + TypeScript; Three.js through TresJS; Tailwind 4 with shadcn-vue
- npm workspaces, package scope `@skema/*`; Git LFS for 3D models
- arduino-cli bundled for compiling; avr8js, rp2040js, an ESP32 layer in WebAssembly, and Pyodide for running
- Supabase for accounts, cloud saves and sharing. No project is set up yet, so these are off.

## Rules

- The app must work with no account and no internet.
- `packages/sim-core` and `packages/emulators` have no Vue or DOM and never read the real clock or `Math.random()`. The same
  seed gives the same run.
- Every change to a project goes through a command in `packages/project-api`.
- Never commit secrets. Supabase settings go in `.env.local`; only the publishable key may reach the app.
- The updater, feedback and downloads point only at Skema's own repository or the makers of a tool.
- Keep `LICENSE`, `NOTICE.md` and every credit. New dependencies need an MIT, Apache, BSD or GPL-compatible licence.
- `NOTICE.md` and the copyright lines in source files name the project Skema started from. The licence requires them;
  nothing else in the app or the documents should.
- Write plans, decisions and research in `docs/`.
- Before you call work done, run `npm run lint`, `npm run format:check`, `npm run typecheck` and `npm test`, and
  `cargo test --workspace` in `apps/desktop/src-tauri` when Rust changed. Look at changed screens in the built app
  (`tools/check/walkthrough.mjs`).
- Ask the owner before anything becomes public: a push to a new place, a release, a post.
