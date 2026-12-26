# Roadmap

Skema is a desktop 3D IoT simulator for computer engineering students, teachers, hobbyists and engineers.

## Goals

1. ESP32 boards run real firmware.
2. Circuits behave correctly for capacitors, diodes and transistors.
3. More parts, instruments, integrations and teaching tools than any free simulator.
4. A design of its own that stays fast on a student laptop.
5. Everything works offline and without an account, except what needs a network by nature.

Not goals: a web version of the editor, AI that we host or charge for, a paid tier.

## Stages

Each stage gets a plan in `docs/plans/` and ends in something that runs.

| Stage | Done when |
|---|---|
| **Own interface** (0.2) | New layout, live map, timeline, build guide, any AI provider. [Plan](plans/2026-12-26-own-interface.md) |
| **Real ESP32** | Real firmware blinks an LED, reads an I2C sensor and an ADC value and joins Wi-Fi, with two boards at once, on Windows |
| **Circuit accuracy** | RC timing, series diodes and partial transistor drive match expected values in tests |
| **Instruments** | Oscilloscope, logic analyzer with decoding, multimeter, step debugger |
| **Parts** | The P0 parts, then P1, each with a model, a behaviour and a test |
| **Learning** | Lessons that check the work, assignments and marking by file |
| **Integrations and cloud** | Library manager, VS Code, GitHub, Home Assistant, sharing and a marketplace |

## Features

P0 comes first, P1 soon after, P2 later.

### Simulation

| Priority | Feature |
|---|---|
| P0 | Real ESP32 firmware (ESP32, S3, C3), including interrupts, FreeRTOS and dual core |
| P0 | Proper analog: capacitors, diode drops, transistor regions (own solver upgrade, or ngspice in WebAssembly) |
| P0 | Several boards talking to each other over UART, I2C, SPI, Wi-Fi |
| P1 | Bluetooth LE, ESP-NOW |
| P1 | Power model: current draw, battery life, brownout, deep sleep |
| P1 | "Real world" mode: sensor noise, contact bounce, packet loss |
| P1 | Damage: burnt LEDs, overloaded pins, with an explanation |
| P2 | STM32, Pico 2, ATtiny85, LoRa between nodes, Thread / Matter |

### Debugging and engineering tools

| Priority | Feature |
|---|---|
| P0 | Oscilloscope and logic analyzer with I2C / SPI / UART decoding |
| P0 | Multimeter probe on any point |
| P1 | Step debugger: breakpoints and variables |
| P1 | Schematic view generated from the 3D wiring |
| P1 | Bill of materials with prices and shop links |
| P1 | Wiring diagram and PDF build guide for the real world |
| P2 | Export to KiCad |

### Learning and classroom

| Priority | Feature |
|---|---|
| P0 | Interactive lessons that check the circuit and code |
| P1 | Assignments with automatic grading and a teacher view |
| P1 | Block coding that shows the generated C++ |
| P2 | Live collaboration, class sessions |

### AI

| Priority | Feature |
|---|---|
| P0 | AI that builds, runs, reads errors and fixes until the test passes |
| P0 | MCP server from day one |
| P1 | "Why is this not working?" using live pin values |
| P1 | Part model from a datasheet |
| P1 | Choice of AI provider, including a user's own key |

## Parts to add

| Priority | Group | Parts |
|---|---|---|
| P0 | Sensors | MPU6050, BMP280 / BME280, DS18B20, NTC thermistor |
| P0 | Time and storage | DS3231 / DS1307 clock, microSD |
| P0 | Displays | ILI9341 and ST7789 colour TFT, MAX7219 matrix, LCD 20x4 |
| P0 | Motion and input | Stepper with ULN2003 / A4988, joystick, rotary encoder |
| P1 | Sensors | HX711 load cell, INA219 current, sound, hall, more MQ gas sensors, soil (capacitive), pH |
| P1 | Communication | GPS, LoRa, nRF24L01, Bluetooth module, GSM |
| P1 | Actuators | 8-channel relay, large servo, linear actuator, peristaltic pump, heater |
| P1 | Power | Solar panel, charger (TP4056), boost converter, fuses |
| P1 | Electronics | 555 timer, op-amp, more 74-series, LED bar, e-paper |
| P2 | Boards | ESP32-S3 / C3 / C6, XIAO family, Pico 2 W, STM32 Blue Pill |
| P2 | Systems | Robot car, robot arm, conveyor, smart door, hydroponics |

Parts should be **data plus a small behaviour script** behind one public format, so users and AI can add them without a new release.

## Integrations

| Priority | Integration |
|---|---|
| P0 | Flash to a real board from the browser (Web Serial) |
| P0 | Arduino library manager (any library, not a fixed list) |
| P1 | VS Code and PlatformIO |
| P1 | GitHub sync and a CI command for testing firmware |
| P1 | Real internet and local network bridge; Home Assistant and Node-RED over MQTT |
| P1 | Embeddable simulation for blogs and course sites |
| P2 | ThingsBoard, Blynk, Firebase, AWS IoT; Google Classroom / LMS |
