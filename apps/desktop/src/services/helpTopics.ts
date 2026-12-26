/** Skema's help. It is part of the app, so it works offline and always matches this version. The website's manual has it too. */
export type HelpBlock =
  | { readonly kind: 'text'; readonly text: string }
  | { readonly kind: 'heading'; readonly text: string }
  | { readonly kind: 'steps'; readonly steps: readonly string[] }
  | { readonly kind: 'terms'; readonly terms: readonly (readonly [term: string, text: string])[] }

export interface HelpTopic {
  readonly id: string
  readonly title: string
  readonly blocks: readonly HelpBlock[]
}

const text = (value: string): HelpBlock => ({ kind: 'text', text: value })
const heading = (value: string): HelpBlock => ({ kind: 'heading', text: value })
const steps = (...values: string[]): HelpBlock => ({ kind: 'steps', steps: values })
const terms = (...values: [string, string][]): HelpBlock => ({ kind: 'terms', terms: values })

export const HELP_TOPICS: readonly HelpTopic[] = [
  {
    id: 'start',
    title: 'Your first circuit',
    blocks: [
      text('Make an LED blink. It takes about two minutes and needs no hardware.'),
      steps(
        'Press "Add a part" and drag an Arduino Uno, a breadboard, a resistor and an LED into the room.',
        'Push the resistor and the LED into the breadboard so that one leg of each shares a row.',
        'Press W for the wire tool. Connect pin D13 to the free end of the resistor, and the short leg of the LED to GND.',
        'Press Run. The Uno already has a blink sketch, so the LED starts to flash.',
        'Select the Uno and open Code to change how fast it blinks. Stop first: parts, wires and code are locked during a run.',
      ),
      text('Or start from a finished system: Project menu, New project, and pick a template.'),
    ],
  },
  {
    id: 'move',
    title: 'Moving parts and wires',
    blocks: [
      terms(
        [
          'Parts',
          'Drag a part with the Select tool. Near a breadboard its legs go into the holes. Press R while you hold it to turn it a quarter.',
        ],
        [
          'Breadboards',
          'Move or turn a breadboard and everything plugged into it goes along, with its wires.',
        ],
        [
          'Wires',
          'Click a wire to select it. Drag one of its ends to another hole, or pull on the middle to bend it.',
        ],
        [
          'Buttons',
          'Point at a button during a run to see what it is called. The buttons of a keypad are also on the right when you select it.',
        ],
      ),
    ],
  },
  {
    id: 'breadboard',
    title: 'The Breadboard view',
    blocks: [
      text('Breadboard shows the same circuit flat, from above. Choose how at the top right.'),
      terms(
        ['As in 3D', 'Every part is where it is in the room.'],
        [
          'Arranged',
          'Skema lines everything up: breadboards in the middle, the other parts around them, names you can read and wires in straight lanes. Nothing moves in the room.',
        ],
        [
          'Picture',
          'Copy the view or save it as a PNG or SVG for a report. Pictures are always on white.',
        ],
      ),
    ],
  },
  {
    id: 'map',
    title: 'The live map',
    blocks: [
      text(
        'The map under the room shows the whole system as lines. Sensors are on the left, boards in the middle, outputs and the network on the right.',
      ),
      terms(
        [
          'Station',
          'A part, the broker or the dashboard. Its newest value is written under it. Click one to select the same part in the room.',
        ],
        [
          'Line',
          'A signal between two parts. Its colour says what kind it is. Wires that pass through a breadboard are drawn as one line.',
        ],
        [
          'Moving dash',
          'A real message or pin change, at the moment it happened. When there are more than ten a second, the line shows how many instead.',
        ],
        ['Broken line', 'A link that does not work. The sentence beside it says why.'],
      ),
      text(
        'Power and ground are hidden to keep the map readable. The power button above the map adds them. With three boards or more, a big system starts with one station per board.',
      ),
    ],
  },
  {
    id: 'timeline',
    title: 'Timeline and rewind',
    blocks: [
      text(
        'The timeline records pin levels, serial lines and network messages of the last run on one time axis, so you can see what caused what.',
      ),
      steps(
        'Press Run and let the system do what you want to look at.',
        'Pause, or press Stop. The recording stays until the next run.',
        'Drag along the timeline. The map shows every value as it was at that moment.',
        'Click a line under "Up to this moment" to jump to it.',
      ),
      text('Rewinding shows the past. It does not run the boards again from that point.'),
    ],
  },
  {
    id: 'room',
    title: 'The room',
    blocks: [
      text('Sensors read the room around them. Open Room to change what they feel.'),
      terms(
        ['Conditions', 'Temperature, humidity, light and time of day for the whole room.'],
        ['Zones', 'A part of the room with its own values, such as a warm corner or wet soil.'],
        ['People and objects', 'Give them a path. Motion and distance sensors see them pass.'],
        [
          'Water and fire',
          'Tanks, taps, hoses, rain, flames and smoke that sensors, pumps and fans react to.',
        ],
      ),
      text(
        'Click an empty spot to see every part and 3D model of the scene. Hide or lock what is in the way.',
      ),
    ],
  },
  {
    id: 'network',
    title: 'Network and MQTT',
    blocks: [
      text(
        'Every project has an MQTT broker at broker.skema.local, port 1883, and a small web service at api.skema.local. Boards reach both without the internet.',
      ),
      heading('A board does not connect'),
      steps(
        'Place a Wi-Fi router. Without one there is no Wi-Fi.',
        'Use the same network name and password in the sketch and on the router. Capitals count.',
        'Look at the signal: click the broker on the map and read the list of devices. Move a board closer to the router if it is weak.',
        'Check that no outage is switched on. Select the broker on the map to see them.',
        'Read the serial output. Most sketches print the reason.',
      ),
      heading('Reaching real servers'),
      text(
        'Click the broker on the map and turn on "Let the boards reach the real internet". Skema asks before the first call to each one. It is off in every new project.',
      ),
    ],
  },
  {
    id: 'checks',
    title: 'What the checks mean',
    blocks: [
      text(
        'Skema checks the wiring while you build. Red checks stop Run. Yellow ones are warnings.',
      ),
      terms(
        [
          'Short circuit',
          'Power is joined straight to ground. On a real bench this can burn a wire or a board. Remove the wire that joins them.',
        ],
        [
          'Two voltages joined',
          'Two supplies with different voltages share one wire. Keep them apart and join only their grounds.',
        ],
        [
          'Two outputs joined',
          'Two pins push against each other on one wire. Make one of them an input or give each its own wire.',
        ],
        [
          'Voltage too high for the pin',
          'A pin gets more than it can take, for example 5 V on a 3.3 V board. The run starts, and the pin burns out when the voltage stays on. Use a voltage divider or a level shifter.',
        ],
        [
          'Too much for the part',
          'The part gets more voltage or current than it can take. You can still press Run: it smokes and burns out, as it would on your desk. Stop and run again for a new one.',
        ],
        [
          'Above the part’s rating',
          'The part gets more voltage than it is made for. Pick a lower supply or a part with a higher rating.',
        ],
        [
          'Two wires in one hole',
          'A pin or a breadboard hole holds only one wire. Use another hole in the same row.',
        ],
        [
          'LED without a resistor',
          'Nothing limits the current. Put a resistor of 220 Ω to 1 kΩ in series.',
        ],
        ['Too much current for the LED', 'The resistor is too small. Use a larger one.'],
        ['Chip without power', 'A logic chip needs VCC and GND before its outputs work.'],
        [
          'Chip input not connected',
          'An open input floats and gives random results. Tie it to VCC, to GND or to a signal.',
        ],
        [
          'Chip output shorted',
          'An output is joined to power, to ground or to another output. Remove that wire.',
        ],
      ),
    ],
  },
  {
    id: 'compile',
    title: 'When a sketch does not compile',
    blocks: [
      steps(
        'Open Checks and press "Show" on the first red line. Later errors are often caused by the first.',
        'Look at the marked line and at the one above it. A missing ; is reported on the next line.',
        '"was not declared in this scope" is a spelling mistake or a missing #include.',
        '"No such file or directory" names a library that is missing. Press "Find library" beside it to look for it and add it.',
      ),
      heading('Libraries'),
      text(
        'Libraries, below the code, lists what you have and searches the Arduino library list. Some come with Skema and work offline; one you add works offline from then on.',
      ),
      steps(
        'Search by part or by name, press Install, then Use in sketch.',
        'For a library on GitHub, paste the address of its page into the same field. A ZIP file works too.',
        'Simulated Uno, Nano, Mega and Pico boards take almost every library made for them. On ESP32 and ESP8266, ones that talk to the chip itself may not compile.',
      ),
      heading('A compiler does not download'),
      text(
        'Arduino boards work offline from the start. ESP and Pico boards download their compiler once, from its maker.',
      ),
      steps(
        'Check the internet connection, then press Try again. A stopped download starts over safely.',
        'A school or office network may block the address shown in the message. Try another network once.',
        'Free up disk space: a compiler needs up to 1 GB.',
        'Antivirus software can hold back new programs. Allow Skema and try again.',
      ),
    ],
  },
  {
    id: 'boards',
    title: 'Upload to a real board',
    blocks: [
      steps(
        'Connect the board with a USB cable that carries data. Many charging cables do not.',
        'Select the board in Skema, open Code and press the arrow beside Upload to board.',
        'Pick the port, then press Upload to board.',
      ),
      heading('My board is not listed'),
      terms(
        [
          'Windows',
          'Boards with a CH340 or CP210x chip need its driver. Install it from the chip maker, then plug the board in again.',
        ],
        ['macOS', 'Recent versions have the drivers. Allow the accessory when macOS asks.'],
        ['Linux', 'Add yourself to the "dialout" group (or "uucp"), then sign out and in again.'],
        ['Every system', 'Close other programs that use the port, such as another serial monitor.'],
      ),
    ],
  },
  {
    id: 'build',
    title: 'Build it for real',
    blocks: [
      text(
        '"Build it for real" turns your project into a shopping list and a wiring checklist. Each step lights its wire in the room, so you can follow it on a real breadboard.',
      ),
      steps(
        'Click an empty spot in the room, then "Build it for real" on the right.',
        'Get the parts on the shopping list. Save it as a spreadsheet or print it if you like.',
        'Tick off one wire after another. Your place is remembered.',
        'Upload the sketch to the real board.',
      ),
    ],
  },
  {
    id: 'ai',
    title: 'Ask AI',
    blocks: [
      text(
        'The assistant can place parts, wire them, write code, run the project and read the results. You choose the service, and pay that service, not Skema.',
      ),
      terms(
        [
          'On this computer',
          'Ollama, LM Studio and similar programs. Nothing leaves your computer. Pick a model that can use tools.',
        ],
        [
          'Online',
          'Claude, OpenAI, Gemini, OpenRouter, Groq, Mistral or DeepSeek with your own key. What you ask and the project go to that service.',
        ],
        [
          'Another AI app',
          'Apps that support MCP can work in the open project. Turn it on in Settings, AI.',
        ],
      ),
      text('Keys are kept in the password store of your computer, never in a project file.'),
    ],
  },
  {
    id: 'keys',
    title: 'Keyboard',
    blocks: [
      terms(
        ['Ctrl K', 'Add a part'],
        ['V, G, R, W, H', 'Select, move, rotate, wire, pan'],
        ['F, Home', 'Look at the selection, go back to the first view'],
        ['B', 'Hide or show the bubbles over pins during a run'],
        ['Ctrl Z, Ctrl Shift Z', 'Undo, redo'],
        ['Ctrl C, Ctrl V, Ctrl D', 'Copy, paste, duplicate'],
        ['Delete', 'Remove what is selected'],
        ['Ctrl N, Ctrl O, Ctrl S', 'New, open, save'],
        ['Esc', 'Stop what you are doing, then clear the selection'],
        ['Arrow keys on the map', 'Go from station to station. Enter selects, F folds a board.'],
      ),
      text('On a Mac, use Cmd instead of Ctrl.'),
    ],
  },
]
