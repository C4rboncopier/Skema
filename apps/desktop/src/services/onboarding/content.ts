import type { LessonStep, TourStep } from '@/types/onboarding'

/** The five tips of the first-run tour. */
export const TOUR_STEPS: readonly TourStep[] = [
  {
    id: 'parts',
    target: 'parts',
    side: 'bottom',
    title: 'Add a part',
    body: 'Boards, sensors and outputs are in here. Pick one, then click the table to place it.',
  },
  {
    id: 'wire',
    target: 'wire',
    side: 'top',
    title: 'Wire it',
    body: 'Pick the wire tool (W), then click one pin and another. A wire gets the colour of its signal.',
  },
  {
    id: 'code',
    target: 'side',
    side: 'left',
    title: 'This side follows what you select',
    body: 'Select a board to see its code, serial output and pins. Select a part to see its settings.',
  },
  {
    id: 'run',
    target: 'run',
    side: 'top',
    title: 'Run',
    body: 'The boards run your real program. Pause at any time, or step 1 ms.',
  },
  {
    id: 'map',
    target: 'map',
    side: 'top',
    title: 'The live map',
    body: 'Your whole system as lines and stations, with live values and messages. Open Timeline to go back to any moment.',
  },
]

export const LESSON_TITLE = 'Build a smart room in 15 minutes'

/** The side-panel lesson: a lamp that comes on when someone walks into a dark room. */
export const LESSON_STEPS: readonly LessonStep[] = [
  {
    id: 'new',
    title: 'Start a blank project',
    detail: 'Open the menu at the top left, then New project, then Blank project.',
  },
  {
    id: 'board',
    title: 'Place an ESP32 and a Wi-Fi router',
    detail:
      'Add a part, then Boards: ESP32 DevKit. The router is under Network. Set its name to Home, password secret.',
  },
  {
    id: 'parts',
    title: 'Add a motion sensor, a light sensor and a relay',
    detail: 'Add a part, then Sensors: PIR HC-SR501 and LDR module. Under Output: 1-channel relay.',
  },
  {
    id: 'wires',
    title: 'Wire them up',
    detail:
      'PIR OUT to D27, light module AO to D34, relay IN to D26. The motion sensor and the relay run on 5 V (VIN), the light module on 3V3. All three share GND.',
  },
  {
    id: 'code',
    title: 'Write the sketch',
    detail:
      'Select the ESP32. Its code opens on the right. Read the pins, publish them over MQTT, switch the relay. The Smart room template has a finished sketch to compare with.',
  },
  {
    id: 'compile',
    title: 'Compile',
    detail: 'Press Compile. The first ESP32 build asks to download the compiler once.',
  },
  {
    id: 'run',
    title: 'Run and watch the live map',
    detail: 'Press Run. Messages move from the ESP32 to the broker. Dim the light in Room.',
  },
  {
    id: 'person',
    title: 'Send someone in',
    detail:
      'Room, then People and objects: add a person who walks past the sensor. The relay clicks and the lamp turns on.',
  },
  {
    id: 'dashboard',
    title: 'Build the dashboard',
    detail: 'Dashboard view: add a gauge for room/light and a switch for room/lamp.',
  },
]
