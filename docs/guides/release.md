# Release setup

`.github/workflows/release.yml` starts by hand: Actions, Release, Run workflow, and pick the `v*` tag. It builds the
Windows installer and attaches it to a **draft** GitHub release. It replaces files of the same name. It signs only when the secrets below exist. Nothing is published by itself.

## 1. Updater signing key (free)
1. Locally: `npm run tauri -w @skema/desktop -- signer generate -w "$HOME/.tauri/skema.key"` (writes a key pair into your home folder; no system install).
2. GitHub repo → Settings → Secrets → Actions: `TAURI_SIGNING_PRIVATE_KEY` (key file content), `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`.
3. Repo → Settings → Variables: `TAURI_UPDATER_PUBKEY` = the **public** key (content of the `.pub` file). The workflow puts it into `tauri.release.conf.json` (`REPLACE_WITH_PUBLIC_KEY` stays in the repo).
4. Never commit the private key. Without these, releases build without the updater.
5. The update feed `latest.json` is written by the `updater-feed` job in release.yml (script `apps/desktop/scripts/updater-feed.mjs`) from the `.sig` files and attached to the draft release. It goes live only when the draft is **published** (not as a pre-release), because the app reads `/releases/latest/download/latest.json`.

## 2. Windows signing (SignPath Foundation, free for open source)
Apply at signpath.org/foundation, create the project and signing policy, add secret `SIGNPATH_API_TOKEN` and variable `SIGNPATH_ENABLED=true`, then wire the `signpath/github-action-submit-signing-request` step in the marked placeholder. Also needs a code signing policy page.

## 3. macOS and Linux (later)
Skema is for Windows first, so GitHub builds and tests only Windows. To bring a system back, add `macos-latest` or
`ubuntu-latest` to the `os` lists in `ci.yml` and `release.yml`; their steps are still there.

### macOS (Apple Developer, paid)
Secrets: `APPLE_CERTIFICATE` (base64 .p12), `APPLE_CERTIFICATE_PASSWORD`, `APPLE_SIGNING_IDENTITY`, `APPLE_ID`, `APPLE_PASSWORD` (app-specific), `APPLE_TEAM_ID`. Tauri signs and notarizes when they are set.
Not done: signing the bundled AVR toolchain binaries and the first-use Zig download. After the first signed build, test on a Mac whether they run un-notarised from app data; if not, sign them in CI before `tauri build`.

### Linux
AppImage, .deb and .rpm are built unsigned. Test the Zig download and an ESP32 compile on a real Linux machine (not done).

## The website

`apps/website` is a static page with a manual. Vercel hosts it for free (settings: `apps/website/public/vercel.json`);
the installer is too large for that and stays in the GitHub release.

- **Look at it here:** `npm run build:local -w @skema/website`, then `npm run preview -w @skema/website`. The download
  button then gives the installer from the build folder.
- **After the app changed:** run `SKEMA_WRITE_WEBSITE=1 npx vitest run --project website` to record the arm, the map and the
  counts again; the tests fail while they differ. After a new installer: `node tools/website/release.mjs`. The pictures of
  the parts come from `tools/website/pictures.mjs`, the ones of the app and its projects from `tools/website/screens.mjs`
  (close Skema first).
- **Check it:** `npm run build:local -w @skema/website`, then `node tools/check/website.mjs <empty folder>`. After a change of
  the arm run it once with `stills`, which draws the pictures for visitors without 3D.

Going online, with the owner's yes, in this order. The licence (GPL) is the reason for it: whoever can get the installer
must be able to get its source.

1. The source of this version is on <https://github.com/C4rboncopier/skema>, open to everyone.
2. A release with the tag `v<version>` there holds the installer, under the name in `apps/website/src/data/release.json`.
3. `node tools/website/release.mjs open`. This turns the download button on. The GitHub button in the footer leads to the source.
4. `npm run build -w @skema/website` (not `build:local`), then, signed in with `npx vercel login`:
   `npx vercel deploy --cwd apps/website/dist --project getskema --prod`. The files go up as they are. Do not import the
   repository there: the 3D models are in Git LFS, which Vercel leaves out until it is switched on.
5. `node tools/check/download.mjs https://getskema.vercel.app/` downloads the installer and compares its size and SHA-256.

## The public repository

The working folder keeps the whole history in Git's SHA-256 format, which cannot be pushed to the public repository (SHA-1).
So <https://github.com/C4rboncopier/Skema> has its own folder next to this one, `../skema-github`, without the history from
before December 2026. To bring newer work there as one commit, commit it here first and run in Git Bash:

```sh
git -C ../skema-github rm -rfq .
git archive HEAD | tar -x -C ../skema-github
git -C ../skema-github add -A
git -C ../skema-github commit -m "Skema <version>"
```

Then look at it and run `git push` in `../skema-github`.

## The Windows installer

Tauri makes the installer. `apps/desktop/src-tauri/windows/setup/window.nsh` gives it Skema's own window by replacing
the page macros that Tauri's script uses; copying, registering and removing files stays Tauri's work. Its pictures come
from `node tools/installer-art.mjs` (run it again when the look or a button's words change).

After a change there, or a new version of Tauri, build once and run:

```powershell
powershell -ExecutionPolicy Bypass -File tools/check/installer.ps1 <empty folder>
```

It installs, updates and removes a stand-in named SkemaTest, so an installed Skema is not touched, and leaves a picture
of every screen in that folder.
