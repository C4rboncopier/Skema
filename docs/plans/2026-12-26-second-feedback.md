# Second round of feedback: version 0.4.0

Asked for after trying 0.3.1: seven fixes, and many more parts with the room settings they need.

## Fixes

| Asked for | What it does now |
|---|---|
| Arranged view: wires still tight, squares behind it gone | Every wire has its own lane with room next to it. The squared paper is back |
| A list of libraries | Libraries window: search Arduino's own list, install, remove, open examples. Add one from a GitHub address or a ZIP file |
| Choose the wire before wiring | A jumper picker shows with the wire tool: seven kinds, and a colour. The next wires follow it |
| Breadboard power supply does not snap | Its four pins go into the rails. Each side has its own 5 V, 3.3 V or off switch |
| Hold a button | Shift + click keeps a finger on it. Click it again to let go |
| 20 V into the half adder | Parts have a highest voltage and current. Too much heats them, then they smoke, burn out and stay broken until the next run. Checks says which part and why |
| Untidy Breadboard view | Parts are drawn as they look from above, print stays inside them, pins stay quiet until they are needed |

## New parts and room settings

- 89 parts: six boards, DIP switches from 1 to 10 levers, sensors, chips, displays, motors, power and small parts. Each
  has a 3D model at its real size, a picture, limits and a drawing for the Breadboard view.
- New boards run compiled code: Uno R4 Minima and WiFi, D1 mini, ESP32-C3 and ESP32-S3 through the WebAssembly layer,
  XIAO RP2040 on the Pico emulator.
- `Serial.print` on a Pico, Pico W and XIAO now shows in the Serial Monitor. It goes over the USB port, which was not
  connected before.
- Room: gas, air pressure, sound, UV and magnets, everywhere or per zone.

## Known limits of 0.4.0, fixed in 0.4.1

| Limit | What it does now |
|---|---|
| The Ethernet shield did not work on Uno R4 | The real Ethernet library is built with the sketch and runs on both R4 boards |
| The RGB light of the ESP32-S3 board showed brightness only | It shows its colour, with `rgbLedWrite` and with the NeoPixel library, which did not compile on ESP32 boards before |
| The analog output of Uno R4 was a fast on/off signal | A0 holds a real voltage. Parts, other pins and the pin readings use it. The two analog outputs of the ESP32 work the same way |
| ArduinoGraphics text did not show on Uno R4 WiFi | The library is included. Text shows and scrolls on the light matrix, also while the sketch goes on |
