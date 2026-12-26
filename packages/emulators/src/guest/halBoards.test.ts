import { MqttBroker, NetworkModel, SimScheduler } from '@skema/sim-core'
import { afterEach, describe, expect, it } from 'vitest'
import { createAvrSimDevice } from '../avr/avrSimDevice'
import { GuestEmulator } from './GuestEmulator'
import { halBoard, type HalMcu } from './halBoards'
import { compileHal, zig } from './halTestKit'
import { createNodeGuestLauncher } from './nodeLauncher'

const launcher = createNodeGuestLauncher()
const running: GuestEmulator[] = []
afterEach(() => {
  for (const g of running.splice(0)) g.dispose()
})

function start(wasm: Uint8Array, kind: HalMcu, partId: string) {
  const net = new NetworkModel({ seed: 3 })
  const broker = new MqttBroker(net)
  net.upsertAccessPoint({ id: 'router', ssid: 'Home', password: 'secret', position: [0, 2, 0] })
  net.addStation({ id: 'board', position: [3, 1, 0] })
  const { profile, ledPin } = halBoard(kind, partId)
  const board = new GuestEmulator({
    deviceId: 'board',
    kind,
    profile,
    program: wasm,
    launcher,
    seed: 3,
    network: { net, stationId: 'board' },
  })
  running.push(board)
  const scheduler = new SimScheduler({ seed: 3 })
  scheduler.registerDevice(net)
  scheduler.registerDevice(broker)
  scheduler.registerDevice(createAvrSimDevice(board))
  const run = (ms: number) => {
    for (let i = 0; i < ms; i++) scheduler.stepSliceSync()
  }
  const changes: { ms: number; high: boolean }[] = []
  const watch = (pin: string) => {
    board.addPinCycleListener((e) => {
      if (e.pinId === board.resolvePinAlias(pin)) {
        changes.push({ ms: Number(e.timeNs) / 1e6, high: e.mode === 'output_high' })
      }
    })
    return changes
  }
  return { board, bus: scheduler.bus, run, watch, ledPin, serial: () => board.stdout.join('\n') }
}

const BUTTON_PIN = 5
/** The parts of the Arduino language every board has. */
const COMMON = `
#include <EEPROM.h>
#include <SPI.h>
#include <Servo.h>
#include <Wire.h>
Servo arm;
volatile int presses = 0;
void onPress() { presses++; }
void setup() {
  Serial.begin(115200);
  pinMode(LED_BUILTIN, OUTPUT);
  pinMode(${BUTTON_PIN}, INPUT_PULLUP);
  attachInterrupt(digitalPinToInterrupt(${BUTTON_PIN}), onPress, FALLING);
  Wire.begin();
  arm.attach(4);
  arm.write(90);
  EEPROM.begin(512);
  EEPROM.write(3, 42);
  char text[12];
  dtostrf(3.14159, 7, 2, text);
  Serial.print("a0 "); Serial.println(analogRead(A0));
  Serial.print("text"); Serial.println(text);
  Serial.println(itoa(-45, text, 10));
  Serial.println(isDigit('7') && !isDigit('x') ? "digit ok" : "digit wrong");
  Serial.print("eeprom "); Serial.println(EEPROM.read(3));
}
void loop() {
  digitalWrite(LED_BUILTIN, HIGH);
  delay(100);
  digitalWrite(LED_BUILTIN, LOW);
  delay(100);
  Serial.print("presses "); Serial.println(presses);
}
`

const BOARDS = [
  { partId: 'uno_r4_minima', kind: 'uno-r4-hal', board: 'uno-r4-minima', a0: 512, led: 'D13' },
  { partId: 'uno_r4_wifi', kind: 'uno-r4-hal', board: 'uno-r4-wifi', a0: 512, led: 'D13' },
  { partId: 'esp32_c3_supermini', kind: 'esp32-hal', board: 'esp32-c3', a0: 2048, led: 'GPIO8' },
  { partId: 'esp32_s3_devkitc', kind: 'esp32-hal', board: 'esp32-s3', a0: 2048, led: 'GPIO48' },
  { partId: 'esp32_devkit', kind: 'esp32-hal', board: 'esp32', a0: 2048, led: 'GPIO2' },
  { partId: 'd1_mini', kind: 'esp8266-hal', board: 'esp8266', a0: 512, led: 'GPIO2' },
] as const

describe.skipIf(!zig)('boards on the HAL', { timeout: 180_000 }, () => {
  it.each(BOARDS)('$partId runs an ordinary sketch', async (b) => {
    const s = start(await compileHal('common', COMMON, b.board), b.kind, b.partId)
    s.board.setAdc(0, halBoard(b.kind, b.partId).profile.logicVoltage / 2)
    const button = `${b.kind === 'uno-r4-hal' ? 'D' : 'GPIO'}${BUTTON_PIN}`
    s.board.setPin(button, true)
    const blinks = s.watch(b.led)
    s.run(130)
    s.board.setPin(button, false)
    s.run(20)
    s.board.setPin(button, true)
    s.run(300)
    const out = s.serial()
    const a0Read = Number(/a0 (\d+)/.exec(out)?.[1])
    expect(Math.abs(a0Read - b.a0)).toBeLessThanOrEqual(b.a0 / 100)
    expect(out).toContain('text   3.14')
    expect(out).toContain('-45')
    expect(out).toContain('digit ok')
    expect(out).toContain('eeprom 42')
    expect(out).toContain('presses 1')
    expect(out).not.toContain('presses 2')
    const highs = blinks.filter((c) => c.high)
    expect(highs.length).toBeGreaterThanOrEqual(2)
    expect(highs[1]!.ms - highs[0]!.ms).toBeCloseTo(200, -1)
  })

  it('the Uno R4 WiFi joins Wi-Fi and draws on its LED matrix', async () => {
    const wasm = await compileHal(
      'matrix',
      `
#include <WiFiS3.h>
#include <Arduino_LED_Matrix.h>
ArduinoLEDMatrix matrix;
const uint32_t corner[] = {0x80000000, 0, 0x1};
uint8_t square[8][12] = {{0, 1}, {1, 1}};
const uint32_t blink[][4] = {{0xffffffff, 0xffffffff, 0xffffffff, 100}, {0, 0, 0, 100}};
void setup() {
  Serial.begin(9600);
  matrix.begin();
  matrix.loadFrame(corner);
  int status = WiFi.begin("Home", "secret");
  Serial.println(status == WL_CONNECTED ? "joined" : "not joined");
  Serial.println(WiFi.SSID());
  matrix.renderBitmap(square, 8, 12);
  delay(1000);
  matrix.loadSequence(blink);
  matrix.play(true);
}
void loop() { delay(5000); }
`,
      'uno-r4-wifi',
    )
    const s = start(wasm, 'uno-r4-hal', 'uno_r4_wifi')
    const lit = () => [...s.board.dots!.lit].flatMap((v, i) => (v ? [i] : []))
    s.run(5)
    expect(s.board.dots).toMatchObject({ cols: 12, rows: 8 })
    expect(lit()).toEqual([0, 95])
    for (let i = 0; i < 100 && !s.serial().includes('Home'); i++) s.run(50)
    expect(s.serial()).toContain('joined')
    s.run(20)
    expect(lit()).toEqual([1, 12, 13])
    s.run(1000)
    const seen = new Set<number>()
    for (let i = 0; i < 10; i++) {
      s.run(37)
      seen.add(lit().length)
    }
    expect(seen).toEqual(new Set([0, 96]))
  })

  it('the Uno R4 WiFi writes text on its LED matrix with ArduinoGraphics', async () => {
    const wasm = await compileHal(
      'text',
      `
#include "ArduinoGraphics.h"
#include "Arduino_LED_Matrix.h"
#include "TextAnimation.h"
ArduinoLEDMatrix matrix;
TEXT_ANIMATION_DEFINE(anim, 40)
void done() { Serial.println("done"); }
void setup() {
  Serial.begin(9600);
  matrix.begin();
  matrix.beginDraw();
  matrix.stroke(0xFFFFFFFF);
  matrix.textFont(Font_5x7);
  matrix.beginText(0, 1, 0xFFFFFF);
  matrix.print("Hi");
  matrix.endText();
  matrix.endDraw();
  delay(100);
  matrix.textScrollSpeed(50);
  matrix.beginText(0, 1, 0xFFFFFF);
  matrix.print("Hi");
  matrix.endText(SCROLL_LEFT); // 11 steps
  matrix.clear();
  matrix.setCallback(done);
  matrix.beginText(0, 1, 0xFFFFFF);
  matrix.print("Hi");
  matrix.endTextAnimation(SCROLL_LEFT, anim);
  matrix.loadTextAnimationSequence(anim);
  matrix.play();
  Serial.println("playing");
}
void loop() { delay(1); }
`,
      'uno-r4-wifi',
    )
    const s = start(wasm, 'uno-r4-hal', 'uno_r4_wifi')
    const rows = () => {
      const { lit } = s.board.dots!
      return Array.from({ length: 8 }, (_, y) =>
        [...lit.subarray(y * 12, y * 12 + 12)].map((v) => (v ? '#' : '.')).join(''),
      )
    }
    const hi = [
      '............',
      '#..#...#....',
      '#..#........',
      '####..##....',
      '#..#...#....',
      '#..#...#....',
      '#..#..###...',
      '............',
    ]
    const moved = (n: number) => hi.map((row) => row.slice(n).padEnd(12, '.'))
    s.run(50)
    expect(rows()).toEqual(hi)
    s.run(50 + 3 * 50 + 25)
    expect(rows()).toEqual(moved(3))
    s.run(7 * 50 + 35)
    // The same text again, played while the sketch goes on.
    expect(s.serial()).toContain('playing')
    s.run(4 * 50 + 15)
    expect(rows()).toEqual(moved(4))
    expect(s.serial()).not.toContain('done')
    s.run(8 * 50)
    expect(s.serial()).toContain('done')
  })

  it('keeps the colour of the LED on the ESP32-S3', async () => {
    const wasm = await compileHal(
      'rgb',
      `
#include <Adafruit_NeoPixel.h>
Adafruit_NeoPixel led(1, RGB_BUILTIN, NEO_GRB + NEO_KHZ800);
void setup() {
  rgbLedWrite(RGB_BUILTIN, 10, 20, 30);
  delay(10);
  led.begin();
  led.setPixelColor(0, led.Color(200, 0, 100));
  led.show();
  delay(10);
  digitalWrite(LED_BUILTIN, HIGH);
}
void loop() { delay(10); }
`,
      'esp32-s3',
    )
    const s = start(wasm, 'esp32-hal', 'esp32_s3_devkitc')
    s.run(5)
    expect(s.board.pixelOn('GPIO48')).toEqual([10, 20, 30])
    s.run(10)
    expect(s.board.pixelOn('GPIO48')).toEqual([200, 0, 100])
    // A plain level takes over from the colour, as LED_BUILTIN does on the real board.
    s.run(10)
    expect(s.board.pixelOn('GPIO48')).toBeNull()
    expect(s.board.getPinState('GPIO48')).toBe('output_high')
  })

  it('holds a DAC pin at a voltage until the pin is used otherwise', async () => {
    const wasm = await compileHal(
      'dac',
      `void setup() {
  dacWrite(25, 51);
  delay(10);
  pinMode(25, OUTPUT);
  delay(10);
  dacWrite(25, 255);
  ledcAttach(25, 1000, 8);
  ledcWrite(25, 128);
}
void loop() { delay(10); }
`,
      'esp32',
    )
    const s = start(wasm, 'esp32-hal', 'esp32_devkit')
    const seen: (string | number | null)[] = []
    s.bus.on('dac:change', (e) => seen.push(e.pinId, e.voltage && Number(e.voltage.toFixed(2))))
    s.run(5)
    expect(seen.splice(0)).toEqual(['D25', 0.66])
    s.run(10)
    expect(seen.splice(0)).toEqual(['D25', null])
    expect(s.board.getPinState('GPIO25')).toBe('output_low')
    s.run(10)
    expect(seen).toEqual(['D25', 3.3, 'D25', null])
  })

  it('the Uno R4 Minima has no Wi-Fi', async () => {
    const sketch = '#include <WiFiS3.h>\nvoid setup() {}\nvoid loop() {}\n'
    await expect(compileHal('nowifi', sketch, 'uno-r4-minima')).rejects.toThrow()
  })

  it('sends colour bytes with the timing a WS2812 reads', async () => {
    const wasm = await compileHal(
      'pixel',
      'void setup() { neopixelWrite(4, 255, 0, 1); }\nvoid loop() { delay(10); }\n',
      'esp32-s3',
    )
    const s = start(wasm, 'esp32-hal', 'esp32_s3_devkitc')
    const edges = s.watch('GPIO4')
    s.run(5)
    const bits = edges
      .map((e, i) => (e.high && edges[i + 1] ? (edges[i + 1]!.ms - e.ms) * 1e6 : null))
      .filter((ns) => ns !== null)
      .map((ns) => (ns > 550 ? '1' : '0'))
      .join('')
    expect(bits).toBe('00000000' + '11111111' + '00000001')
  })
})
