import {
  HELP_TOPICS,
  type HelpBlock,
  type HelpTopic,
} from '../../desktop/src/services/helpTopics.ts'
import projects from './data/projects.json' with { type: 'json' }

/*
 * The manual: the help pages of the app, as they are, with chapters for people who have not opened it before.
 */
export type Block =
  HelpBlock | { readonly kind: 'picture'; readonly view: string; readonly alt: string }
export interface Chapter {
  readonly id: string
  readonly title: string
  readonly blocks: readonly Block[]
}
export interface Group {
  readonly title: string
  readonly chapters: readonly Chapter[]
}

const text = (value: string): Block => ({ kind: 'text', text: value })
const steps = (...values: string[]): Block => ({ kind: 'steps', steps: values })
const terms = (...values: [string, string][]): Block => ({ kind: 'terms', terms: values })
const picture = (view: string, alt: string): Block => ({ kind: 'picture', view, alt })

/** Entries of the app's help that are about other systems than the one on the page. */
const ELSEWHERE = /^(macOS|Linux|On a Mac|Simulated Uno)/

const fromApp = (id: string, ...more: Block[]): Chapter => {
  const topic = HELP_TOPICS.find((t) => t.id === id) as HelpTopic
  const blocks = topic.blocks.flatMap((block): Block[] => {
    if (block.kind === 'text') return ELSEWHERE.test(block.text) ? [] : [block]
    if (block.kind === 'steps')
      return [{ ...block, steps: block.steps.filter((s) => !ELSEWHERE.test(s)) }]
    if (block.kind === 'terms')
      return [{ ...block, terms: block.terms.filter(([term]) => !ELSEWHERE.test(term)) }]
    return [block]
  })
  return { id, title: topic.title, blocks: [...blocks, ...more] }
}

export const MANUAL: readonly Group[] = [
  {
    title: 'Start here',
    chapters: [
      {
        id: 'install',
        title: 'Install Skema',
        blocks: [
          text(
            'Skema runs on Windows 10 and 11. You do not need an account, and after installing it works without internet.',
          ),
          steps(
            'Download the installer from the Skema page and open it.',
            'If Windows shows a blue warning, choose More info, then Run anyway. The installer has no paid signature, so Windows does not know its maker.',
            'Pick a folder or keep the one it shows, and press Install.',
            'Open Skema. A short tour shows you around; you can start it again from the ? menu at the top right.',
          ),
          text(
            'To remove Skema, use Installed apps in the Windows settings. Your saved projects stay where they are.',
          ),
        ],
      },
      {
        id: 'window',
        title: 'The window',
        blocks: [
          picture('scene', 'Skema with the robot arm project open'),
          terms(
            [
              'Top bar',
              'The project menu on the left, the views in the middle: 3D, Breadboard, Dashboard and Side by side. Room and Ask AI open on the right.',
            ],
            [
              'The room',
              'The large 3D view where your parts stand. Add a part is at its top left.',
            ],
            [
              'The run bar',
              'Run, Pause, a single step, the clock and the speed, then the tools for moving and wiring.',
            ],
            [
              'Side panel',
              'What you selected: its code, its serial output and its settings. With nothing selected it lists the whole project.',
            ],
            [
              'The strip',
              'Along the bottom: Live map, Timeline, Messages, Plot and Checks. Fold it away when you want more room.',
            ],
          ),
        ],
      },
      fromApp('start'),
      {
        id: 'examples',
        title: 'Example projects',
        blocks: [
          text(
            'Open the project menu, choose New project and pick one. Each comes complete, with parts, wires and code. Press Run, then change something.',
          ),
          terms(...projects.map((p): [string, string] => [p.name, `${p.text} Uses: ${p.boards}.`])),
        ],
      },
    ],
  },
  {
    title: 'Build',
    chapters: [
      {
        id: 'parts',
        title: 'Finding and placing parts',
        blocks: [
          picture('library', 'The list of parts, open over the room'),
          steps(
            'Press Add a part, or Ctrl K, and type what you need: a name such as "servo", or a chip such as "SSD1306".',
            'Drag the part into the room. A double-click places it for you.',
            'Near a breadboard, its legs go into the holes. Near a shield or another board that fits, Skema asks whether to connect the two.',
            'Select a part to rename it, give it an exact position or change its settings on the right.',
          ),
          text(
            'Hold Shift to select several parts. Then you can move, line up, copy or delete them together.',
          ),
        ],
      },
      fromApp('move'),
      {
        id: 'wires',
        title: 'Wiring',
        blocks: [
          steps(
            'Press W, or choose the wire in the run bar.',
            'Click one pin, then the other. Breadboard holes are pins too.',
            'Pick the kind of jumper and its colour before you draw: red for power, black for ground, and a signal colour for the rest.',
          ),
          text(
            'Wires that belong together form a connection. Give it a name on the right, and the map and the wiring guide use that name.',
          ),
          text(
            'Steppers and servos bring their own plug: put one beside its driver and Skema offers to connect every wire at once.',
          ),
        ],
      },
      fromApp(
        'breadboard',
        picture('breadboard', 'The smart room, arranged in the Breadboard view'),
      ),
      fromApp('checks'),
    ],
  },
  {
    title: 'Code and run',
    chapters: [
      {
        id: 'programming',
        title: 'Boards and their code',
        blocks: [
          picture('code', 'The sketch of the robot arm in the editor'),
          text(
            'Select a board and open Code. Every board has its own program, and they all run together.',
          ),
          terms(
            [
              'Arduino',
              'Uno, Nano, Mega, Pro Mini, Uno R4 Minima and Uno R4 WiFi. Written in Arduino C++.',
            ],
            [
              'ESP',
              'ESP32, ESP32-C3, ESP32-S3, ESP32-CAM, NodeMCU, D1 mini and ESP-01. Written in Arduino C++.',
            ],
            ['RP2040', 'Pico, Pico W and XIAO RP2040. Written in Arduino C++.'],
            ['Raspberry Pi', 'Pi 4 and Pi 5. Written in Python, with OpenCV for pictures.'],
          ),
          text(
            'Compile builds the program on your own computer. The first time takes a little longer; after that it is about a second for an Uno.',
          ),
        ],
      },
      {
        id: 'run',
        title: 'Running a project',
        blocks: [
          steps(
            'Press Run. Skema compiles what changed and starts every board.',
            'Press Pause to hold time, and the step button to go on by one millisecond.',
            'Choose a speed from 0.25× to 4×. Slow is good for watching a signal, fast for waiting for a plant to dry.',
            'Press Stop to change parts, wires or code again.',
          ),
          terms(
            [
              'Buttons, knobs and keys',
              'Click and hold them in the room, as you would on the desk.',
            ],
            ['Bubbles', 'The small labels over pins show their level. Press B to hide them.'],
            ['Serial', 'What the board prints, in the side panel. You can also send text to it.'],
            ['Plot', 'Numbers that a board prints, drawn as a curve in the strip.'],
          ),
        ],
      },
      fromApp('compile'),
    ],
  },
  {
    title: 'See what happens',
    chapters: [
      fromApp('map'),
      fromApp(
        'timeline',
        picture('network', 'The timeline and the network panel of the smart room'),
      ),
      fromApp('room', picture('room', 'The conditions of the room, open on the right')),
      {
        id: 'motion',
        title: 'Motors and moving pieces',
        blocks: [
          text(
            'Motors turn as fast as your code tells them to. Pieces that are screwed onto a motor move with it, and their wires follow.',
          ),
          terms(
            [
              'Stepper motors',
              'NEMA 17 motors with A4988, DRV8825, TB6600 or TB6612 drivers or a CNC shield, and the small 28BYJ-48 with its ULN2003 board.',
            ],
            ['Servos', 'On a pin, or up to sixteen on a PCA9685 board.'],
            [
              'Relays',
              'From one to eight channels, bare or solid state. They click over when their input does.',
            ],
            [
              'Arm pieces',
              'Bases, joints, arms and a magnet that lifts a steel disc. Put a piece next to one that fits and choose Connect.',
            ],
          ),
        ],
      },
      {
        id: 'cameras',
        title: 'Cameras',
        blocks: [
          text(
            'An ESP32-CAM or a Pi Camera sees the room from where it stands. Select the board and open Camera to look through it, take a snapshot or open the picture in its own window.',
          ),
          text(
            'The picture can also come from your webcam or from a file. You choose it in the settings of the camera.',
          ),
        ],
      },
    ],
  },
  {
    title: 'Connect',
    chapters: [
      fromApp('network'),
      {
        id: 'dashboard',
        title: 'Dashboards',
        blocks: [
          picture('dashboard', 'A dashboard with a gauge, a value, a switch and a chart'),
          steps(
            'Open Dashboard at the top.',
            'Add a Gauge, a Line chart, a Switch or a Value tile.',
            'Give it a topic, such as room/light. A switch sends its message to a topic, the others show what arrives.',
            'Press Run and use it. Side by side shows the dashboard next to the room.',
          ),
        ],
      },
      fromApp('ai'),
    ],
  },
  {
    title: 'Make it real',
    chapters: [
      fromApp('build', picture('build', 'The build guide of the robot arm')),
      fromApp('boards'),
    ],
  },
  {
    title: 'Your own things',
    chapters: [
      {
        id: 'models',
        title: 'Your own rooms and parts',
        blocks: [
          terms(
            [
              'A 3D model',
              'Project menu, Import a 3D model. Skema reads .glb, .gltf, .obj and .stl. Say what it is: a room, a case or a moving piece.',
            ],
            [
              'A new part',
              'In the parts list, press New part. Draw the board, place its pins and say how it behaves. It then works like every other part.',
            ],
          ),
        ],
      },
      {
        id: 'files',
        title: 'Saving your work',
        blocks: [
          text(
            'Ctrl S saves the project as one .skema file with its parts, wires, code, room and dashboard. Copy it, back it up or give it to someone else.',
          ),
          text(
            'If the computer stops in the middle of your work, Skema offers what you had not saved the next time it opens.',
          ),
        ],
      },
      fromApp('keys'),
    ],
  },
]
