# The installer's own window

Asked for: an installer with Skema's look. Chosen from two mockups: a full window of our own, for installing and
removing.

- **Screens:** Install (folder, desktop shortcut), the copying as a line from station to station, "Skema is ready".
  Remove, the same line, "Skema is removed".
- **Already installed:** the first screen says Update, Reinstall or Install an older version instead, with both version
  numbers, and has one button. Files are replaced where they are.
- **Skema still open:** the installer asks to save and close it. Tauri's own offer to end it could lose work.
- **Removing:** one box, not ticked, for settings, recovery copies and downloaded compilers.
- **How:** new bodies for the page macros of NSIS's Modern UI, included through Tauri's `installerHooks`. No copy of
  Tauri's template, so its fixes keep arriving.
- **Not possible:** Windows' "unknown publisher" warning goes away only with a paid signing certificate.
- **Proof:** `tools/check/installer.ps1`, and the real installer opened on a PC.
