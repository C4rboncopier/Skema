# Feature checklist

Everything Skema can do, and how it was last checked. A change may move a feature to another place on the screen, but may not lose it.

- **App**: done in the built app by a script in `tools/check`.
- **Seen**: the screen was opened and looked at, but not every control was used.
- **Tests**: the named automated tests cover it.

## 1. Start here

| Feature | Status | Evidence | Note |
|---|---|---|---|
| Install on Windows | works | App | Installed, opened and removed with Skema's own installer |
| The installer's own window: install, update, reinstall, go back to an older version | works | Stand-in | `tools/check/installer.ps1`: folder and disk checks, desktop shortcut, mouse and keyboard, app still open, a file that cannot be written |
| Remove Skema, with or without settings and compilers | works | Stand-in | Same script. Saved projects are never touched |
| Automatic and silent updates | works | Stand-in | Same script, with the switches the updater uses |
| Install on macOS and Linux | not testable | | Needs those computers |
| Blink an LED | works | Prefetch smoke test compiles Blink; Tests: `phase3ExitGate` | |
| First-run tour, restart from Help | works | App | |
| Lesson "Build a smart room" | works | App | Opened; steps not followed |
| New project, blank or template | works | App | 15 templates |
| Check for updates | not testable | | Needs a published release |

## 2. The editor

| Feature | Status | Evidence | Note |
|---|---|---|---|
| Side panel, strip, dock, fold and unfold | works | App | Replaced the older panels; every control has a new place |
| Live map of the whole system | works | App; Tests: `systemMap`, `layout`, `recorder` | Folds big systems to one station per board |
| Timeline, go back to a moment | works | App; Tests: `lanes`, `systemMap` | |
| Build it for real: steps, shopping list, print, spreadsheet | works | App; Tests: `buildGuide` | |
| Views: 3D, Breadboard, Split, Dashboard, fullscreen | works | App | |
| Breadboard view, arranged; copy or save it as a picture | works | App (`arranged.mjs`); Tests: `arrangedLayout` | The save window itself was not scripted |
| Camera: Perspective, Top, Front | works | App | Home and focus: Seen only as shortcuts |
| Tools: Hand, Select, Move, Rotate, Wire, Delete | works | App | Move and Rotate were selected, not dragged; Tests: `selectionMath`, `placementMath` |
| Undo, redo, shortcuts | works | App | |
| Settings, six sections | works | App | |
| Graphics quality | works | App | Low and High switched; Auto: Tests `graphics` |

## 3. Placing and arranging parts

| Feature | Status | Evidence | Note |
|---|---|---|---|
| Library, filters, search | works | App | 249 parts |
| Drag into the room | works | App | |
| Snap to grid, breadboard, sockets | works | Tests: `breadboardSnap`, `headerSockets`, `takenHoles` | |
| Breadboard power supply plugs into both rails | works | App (`seating.mjs`); Tests: `powerSeat`, `regulators` | |
| Hide the bubbles over pins during a run (button in the view bar, or B) | works | App (`arm.mjs`); Tests: `ViewPill`, `layoutStorage` | Faults such as Burned out still show |
| Parts in a breadboard stay in their holes when it moves or turns | works | App (`seating.mjs`); Tests: `carrying`, `seating` | |
| Select several, duplicate, delete | works | App | |
| Align, distribute, group move, copy, paste | works | Tests: `selectionMath`, `commands` | |
| Rename, exact position, properties, pin labels | works | Tests: `PartInspector`, `PartPropertiesSection`, `commands` | |
| Scene list: show, hide, lock | works | Seen | |

## 4. Wiring

| Feature | Status | Evidence | Note |
|---|---|---|---|
| Wire tool in the 2D view | works | App (`files.mjs`) | |
| Pick the jumper and colour of the next wires | works | App (`feedback.mjs`); Tests: `jumpers` | |
| Move a wire's end to another hole, pull a wire to bend it | works | App (`seating.mjs`); Tests: `viewportForwarding` | |
| Wire tool in 3D | works | Tests: `wiringFeel`, `wireGeometry` | Dragging in 3D was not scripted |
| Colours, ends, curves, bends | works | Tests: `wireGeometry`, `wireJoints`, `wireLayout`, `WireInspector` | |
| Net names | works | Seen | |
| Problems list | works | Tests: `netSolver`, `powerInputs`, `occupancy` | |

## 5. Code and running

| Feature | Status | Evidence | Note |
|---|---|---|---|
| Names on buttons, keypad and remote keys during a run | works | App (`arranged.mjs`); Tests: `pressableLabel` | |
| Code editor per board, error lines, Pi files | works | Tests: `MonacoCodeEditor`, `PiCodePanel` | |
| Compile Arduino on this computer | works | App | First compile about 12 s or more, repeats about 1 s |
| Compile ESP32, ESP8266 | works | App; Tests: `esp8266Hal`, `esp32Hal` | Compiler downloaded in the app (100 MB, 18 s). First run 6 to 7 s |
| Compile Pico | works | App | Compiler downloaded in the app (210 MB, 41 s). First run 25 s |
| Built-in libraries | works | App (templates); Tests: `phase3ExitGate` | |
| Libraries window: search, install, GitHub, remove | works | App (`feedback.mjs` with `online`) | Bounce2 and OneButton built for an Uno and an ESP32. ZIP files: same path in arduino-cli, the file window was not scripted |
| Run, pause, step 1 ms, stop | works | App | |
| Speed 0.25× to 4× | works | App (`speeds.mjs`) | "Parking sensor" at 1×, 2× and 4× gets exactly that; the menu also works while running |
| Editing locked while running | works | App | |
| Serial Monitor and Plotter | works | App | Sending text not tried |
| Live pin levels and readings | works | Seen | Pin labels show in 3D |
| Parts burn out from too much voltage or current | works | App (`feedback.mjs`); Tests: `simSessionCore.burning` | The half adder on 20 V |
| Hold a button, key or touch pad | works | App (`feedback.mjs`, `arranged.mjs`) | |
| Buzzer sound | works | Tests: `buzzers` | Not listened to |
| Buttons, knobs, keypad, touch, remote | works | Tests: `simSessionCore.inputs`, `simSessionCore.gasIr` | |

## 6. The room

| Feature | Status | Evidence | Note |
|---|---|---|---|
| Time of day, day and night | works | Seen; Tests: `environment` | |
| Room and zone values, with gas, pressure, sound, UV and magnets | works | App; Tests: `world`, `environment`, `newSensors` | |
| Moving objects | works | App; Tests: `world` | Added through the command layer |
| Water: tanks, pots, taps, hoses, rain | works | App; Tests: `simSessionCore.water`, `water` | Added through the command layer |
| Fire, smoke, burning | works | App; Tests: `simSessionCore.fire`, `fire` | Added through the command layer |
| Sensor curves | works | Tests: `sensorCurves`, `SensorCurveSection` | |
| RFID cards | works | Tests: `simSessionCore.rfid`, `RfidSection` | |

## 7. Your own 3D room or model

| Feature | Status | Evidence | Note |
|---|---|---|---|
| Import `.glb`, `.gltf`, `.obj`, `.stl` | works | Tests: `modelImport`, `modelImportClient` | The speed project shows an imported room |
| Roles, materials, zones, mounts, moving parts | works | Tests: `modelImport`, `partBridge` | |

## 8. Boards

| Feature | Status | Evidence | Note |
|---|---|---|---|
| Uno, Nano, Mega, Pro Mini | works | App (Uno); Tests: `avr`, `integration` | |
| ESP32, ESP32-CAM | works | Tests: `esp32Hal`, `esp32Cam` | ESP32 templates run in the app |
| NodeMCU, ESP-01 | works | App (NodeMCU, default sketch); Tests: `esp8266Hal` | |
| Pico, Pico W | works | App (Pico, default sketch); Tests: `Rp2040Emulator`, `simSessionCore.pico` | NeoPixel on a Pico is a known gap |
| Uno R4 Minima and WiFi, D1 mini, ESP32-C3, ESP32-S3, XIAO RP2040 | works | App (`feedback.mjs`, all six in one run); Tests: `halBoards`, `simSessionCore.newBoards` | |
| Analog output (DAC) of Uno R4 and ESP32 | works | App (Uno R4, `feedback.mjs`); Tests: `halBoards`, `simSessionCore.newBoards` | A steady voltage |
| Colour LED of the ESP32-S3 | works | App (`feedback.mjs`); Tests: `halBoards`, `simSessionCore.newBoards`, `partVisuals` | |
| Text on the LED matrix of Uno R4 WiFi | works | App (`feedback.mjs`); Tests: `halBoards` | With ArduinoGraphics, included |
| Ethernet shield on Uno R4 | works | App (`feedback.mjs`); Tests: `ethernetShield`, `simSessionCore.ethernet` | |
| `Serial` of a Pico over USB | works | Tests: `Rp2040Emulator` | As on a real one, lines printed before the port is connected are lost; `while (!Serial) {}` waits for it |
| Raspberry Pi 4 and 5 in Python | works | App; Tests: `piTier1` | |

## 9. Shields, HATs and base boards

| Feature | Status | Evidence | Note |
|---|---|---|---|
| Mount, stack, unmount, conflicts | works | App (templates); Tests: `mounting`, `MountSection` | |
| Asks to connect two parts that fit when one is put next to the other; the side panel offers it from any distance | works | App (`motion.mjs`); Tests: `connectOffers`, `ConnectCard` | Boards mount. Steppers and servos get the wires of their plug |
| 7 shields, 4 Pi boards, 3 base boards | works | App (5 shields, Sense HAT); Tests: `shields`, `hats`, `baseBoards`, `motionParts` | |

## 9a. Motors, drivers and relays

| Feature | Status | Evidence | Note |
|---|---|---|---|
| NEMA 17 (3 lengths) on A4988, DRV8825, TB6600, CNC shield or TB6612 | works | App (`motion.mjs`); Tests: `motionParts`, `motionParts.uno` (real sketches) | Faster than about 1875 full steps a second the motor stands still and the driver says so |
| 28BYJ-48 (5 kinds) on two ULN2003 boards | works | Tests: `motionParts`, `motionParts.uno` with the Stepper library | |
| Servo board PCA9685, continuous servo, N20 gear motor, electromagnet | works | Tests: `motionParts`, `motionParts.uno` | |
| Relays: bare, 1, 2, 4 and 8 channels, solid state | works | Tests: `motionParts`, `motionParts.uno` | |
| Pieces that are screwed onto each other: gearbox, arm base, turntable, two arms, magnet holder | works | App (`arm.mjs`); Tests: `armPieces`, `connectOffers`, `mountInspector`, `mountTargets` | The Connect question offers them. What hangs under the table is lifted onto it |
| Closed arm: a joint with its motor and gears inside, hollow pieces, and all cables inside down to the sockets of the base | works | App (`arm.mjs`); Tests: `armPieces`, `connectOffers`, `templates.robotArm` | Breadboard shows the base only; the open pieces of 0.6.0 are still there |
| Pieces and their wires move with the motors, up to the stops of a joint | works | App (`arm.mjs`); Tests: `mechanics`, `wireMotion`, `templates.robotArm` | They have no weight and pass through things in their way |
| The magnet picks up a steel disc and drops it | works | App (`arm.mjs`); Tests: `mechanics`, `templates.robotArm` | Only the steel disc |
| Motors show their turn with several boards in one project | works | Tests: `nearestBoard`, `templates.robotArm` | |

## 10. Cameras

| Feature | Status | Evidence | Note |
|---|---|---|---|
| ESP32-CAM, Pi Camera 2 and 3 | works | App (two templates); Tests: `camera`, `esp32Cam`, `piCamera` | |
| Picture from room, webcam, file | works | Tests: `CameraSection`, `simWorkerApi.camera` | Webcam not opened |
| Camera tab, snapshot, pop-out | works | Tests: `CameraPanel` | |
| OpenCV on the Pi | works | App | Packages downloaded on first use (14 MB) |

## 11. Network and MQTT

| Feature | Status | Evidence | Note |
|---|---|---|---|
| Router, signal, addresses | works | App; Tests: `network` | |
| MQTT broker, topics, publish, retained | works | App; Tests: `simSessionCore.network` | |
| Packet list | works | App | |
| Outages | works | App | Device dropped off and reconnected |

## 12 to 14. Dashboard, real network, real boards

| Feature | Status | Evidence | Note |
|---|---|---|---|
| Gauge, chart, switch, value tile | works | App; Tests: `DashboardView` | |
| Real network, permission, secrets | works | Tests: `realNet`, `plantMonitor.realnet`, `RealNetworkSection` | Left off in the app |
| Upload and serial over USB | not testable | Tests: `HardwareUi`, `UploadToBoardButton` | Needs a real board |

## 15. Make your own part

| Feature | Status | Evidence | Note |
|---|---|---|---|
| Part Builder | works | Seen; Tests: `custom`, `spec`, `preview` | No part was built by hand |
| Behaviour, scripts, controls | works | Tests: `scriptHost`, `sdk`, `controls` | |
| Upload a part | not testable | | Needs a cloud project |

## 16. AI

| Feature | Status | Evidence | Note |
|---|---|---|---|
| Assistant with a model on this computer | works | App (Ollama, `qwen3:4b`) | Answered about the wiring and suggested a part |
| Assistant with your own key: 7 services or another server | not testable | Seen; Tests: `aiSettings`, `chatFormat`, `ai.rs` | Needs a key for each service |
| Connect Claude or another MCP app | works | Tests: `mcpBridge.e2e` with the real bridge | |
| AI-made parts | works | Tests: `customParts`, `mcpTools` | |

## 17. Save, cloud and sharing

| Feature | Status | Evidence | Note |
|---|---|---|---|
| Open and save files | works | App (`files.mjs`) | |
| Crash recovery | works | App | Offered the unsaved work after the app was closed by force |
| Sign in, cloud copy, versions, share links, marketplace | not testable | Buttons hide themselves; Settings says cloud is not set up | Needs a cloud project |

## 18. Help

| Feature | Status | Evidence | Note |
|---|---|---|---|
| Feedback, diagnostics, privacy switches | works | App | Both privacy switches start off; feedback not sent |

## 19. Website

Checked with `tools/check/website.mjs` (375, 768, 1440 and 1920 px, light and dark; mouse and keyboard).

| Feature | Status | Evidence | Note |
|---|---|---|---|
| Dotted background that answers the pointer | works | Page | |
| Arm follows the mouse, moves aside for its code, runs it on scroll, comes apart | works | Page | A recording of the Robot arm project |
| 3D room: walk the visitor, turn it, daylight, lamp switch | works | Page, unit | Same rule and numbers as the Smart room project |
| Live map with lines to cut; the arm beside it loses that joint | works | Page, unit | Results recorded from the simulator |
| Flat pictures of the app, one at a time | works | Page | Taken from the app with `tools/website/screens.mjs` |
| Parts that move by themselves, can be dragged and paused | works | Page | Real 3D models on wide screens, pictures on phones |
| Projects to leaf through | works | Page, unit | All projects of the app |
| Manual with chapters and search | works | Page, unit | Has every help page of the app |
| Theme switch, station map, footer | works | Page | |
| Download with next steps | works here only | Page, unit | Closed until the repository is public |
| Less motion, no 3D, no scripts | works | Page | |

## Starter templates

| Template | Status | Result |
|---|---|---|
| Parking sensor | works | 1.00× speed, MQTT messages sent |
| Fire alarm | works | 1.00× |
| Sensor shield + servo | works | 1.00× |
| LCD keypad menu | works | 1.00× |
| Motor shield car | works | 1.00× |
| Ethernet DHT server | works | 1.00×, got its IP address |
| Sense HAT weather | works | 1.00× |
| Half adder | works | 1.00× |
| Smart room | works | 1.00×, MQTT connected, lamp on |
| Greenhouse | works | 1.00×, MQTT connected, pump on |
| Plant monitor | works | 1.00×, Wi-Fi connected; its web server is a separate program (`examples/plant-monitor`), not started, so it reports "connection refused" |
| ESP32 base + pump | works | 1.00× |
| ESP32-CAM stream | works | 1.00×, camera page address printed |
| Pi camera motion | works | 1.00×, motion found |
| Robot arm | works | 1.00×, the disc goes to the other side and back, no step lost |
