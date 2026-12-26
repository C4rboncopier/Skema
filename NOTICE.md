# Notice

## Origin

Skema is a modified version of [Cirku](https://github.com/M1cko25/Cirku), copyright 2026 Mico Jake Lutiva and the Cirku
contributors, starting from commit `3265972d12c196d89ebd91301729ec0d344ea907a31d5527baa5060d450b6e62`. It has been modified
since December 2026 by the Skema contributors. Skema is not made or endorsed by Cirku's authors.

## Licence

Skema is under the [GNU General Public License, version 3 only](LICENSE) (GPL-3.0-only). It
comes with no warranty.

## 3D models

Some of the 3D models are derived from the
[KiCad libraries](https://www.kicad.org/libraries/license/) and stay under
[CC-BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Credit for those goes to the KiCad
library contributors. The project Skema started from does not record which models they are; when one is identified it will
be listed here.

## Included in the installer

| What | Licence | Source |
|---|---|---|
| Arduino CLI 1.6.0 | GPL-3.0 | <https://github.com/arduino/arduino-cli> |
| Arduino AVR core and AVR GCC compiler | LGPL-2.1, GPL and others | <https://github.com/arduino/ArduinoCore-avr>, <https://github.com/arduino/toolchain-avr> |
| Arduino libraries | See the [list](apps/desktop/src-tauri/resources/arduino-libraries/THIRD_PARTY_LICENSES.md) | In the list |
| ArduinoGraphics (Arduino SA) | [MPL-2.0](apps/desktop/src-tauri/resources/arduino-libraries/ArduinoGraphics/LICENSE) | <https://github.com/arduino-libraries/ArduinoGraphics> |
| avr8js, rp2040js | MIT | <https://github.com/wokwi/avr8js>, <https://github.com/wokwi/rp2040js> |
| Pyodide | MPL-2.0 | <https://github.com/pyodide/pyodide> |
| Three.js, Vue, Monaco Editor | MIT | <https://github.com/mrdoob/three.js>, <https://github.com/vuejs/core>, <https://github.com/microsoft/monaco-editor> |
| Tauri | MIT or Apache-2.0 | <https://github.com/tauri-apps/tauri> |
| Hanken Grotesk | [OFL-1.1](apps/desktop/public/fonts/HankenGrotesk-OFL.txt) | <https://github.com/marcologous/hanken-grotesk> |
| JetBrains Mono | [OFL-1.1](apps/desktop/public/fonts/JetBrainsMono-OFL.txt) | <https://github.com/JetBrains/JetBrainsMono> |

Every other package, with its version, is in `package-lock.json` and `apps/desktop/src-tauri/Cargo.lock`.

## Downloaded when you first need it

The app fetches these from their makers. They are not part of the installer: Zig (MIT), the Arduino cores for
other boards, and numpy and OpenCV for simulated Pi cameras.

Arduino, Raspberry Pi, ESP32 and other product names belong to their owners. Skema is not connected to them.
