# Add a part

Step-by-step guide for adding a sensor, actuator, display, passive component, or board to `@skema/parts`.
For 3D Blender modelling and GLB export rules, see [3D models](3d-models.md).

## 1. Create the part folder
Create `packages/parts/src/<category>/<part-id>/` where `<category>` is one of:
`actuators | basic | boards | displays | drivers | input | lights | mechanics | power | prototyping | sensors`
and `<part-id>` is lowercase `^[a-z0-9][a-z0-9_-]*$` matching the folder name.

Required files:
- `part.json` — manifest validated against `partManifestSchema` (`@skema/parts/sdk`).
- `model.glb` — Y-up, metres, seating origin at `[0, 0, 0]`, `pin_<id>` contact empties ([3D models](3d-models.md)).
- `thumbnail.png` — 512 px preview for the Parts palette.

## 2. Author `part.json`
Every manifest must satisfy `partManifestSchema` in `packages/parts/src/sdk/schema.ts`:
- `id`, `name`, `category`, `fidelity` (`logic-level | behavioural | cycle-accurate | full-OS`)
- `pins[]`: unique `id`, `label`, `type` (`digital | analog | power | gnd | i2c | spi | uart | onewire | pwm | passive | terminal | ethernet | anchor | nc`), optional `voltage`, `direction` (`input | output | bidirectional | power | ground | passive | nc`), `position3d` (`[x, y, z]` m), `position2d` (`[x, y]`), `physical` (header pin number)
- `model`: `"model.glb"` or structured `{ path, scale?, boundsM?, animatedNodes?, lightNodes?, screenNode?, senseNodes? }`
- `symbol`: `"symbol.svg"` or structured `{ path, widthMm?, heightMm?, pinAnchors? }`
- `properties`: default values; register any new property key in `PROPERTY_META` (`packages/parts/src/propertyMeta.ts`) so the inspector renders typed units/choices/switches instead of falling back to read-only.
- `connectivity` (optional): `{ kind: "breadboard", columns, rowGroups, rails }` or `{ kind: "groups", groups }`.
- `behaviour` (optional): behaviour module id when the part has runtime simulation logic.

## 3. Write the pure TypeScript behaviour module
Implement `PartBehaviourModule` from `@skema/parts/sdk` (strictly UI-free and deterministic — **no Vue, Three.js, DOM, `Date.now()`, or `Math.random()`**):

```ts
import type { PartBehaviourModule } from '@skema/parts/sdk'

export const mySensorBehaviour: PartBehaviourModule = {
  partIds: ['my_sensor'],
  fidelity: 'behavioural',
  create(ctx) {
    // Initialize deterministic state from ctx.properties, ctx.position, ctx.forward, ctx.rng
    return {
      step(inputs) {
        // Read inputs.pins, inputs.pinEdges, inputs.i2cTransactions, inputs.environment, inputs.world, inputs.timeNs
        // Return { pinDrives?, analogVoltages?, pulses?, bridges?, i2cReadResponses?, visual? }
        return {}
      },
      reset() {
        // Restore state to virtual t = 0
      },
    }
  },
}
```

Use `inputs.environment` for local temperature/humidity/light/soil fields, `inputs.world.raycast(...)` for directional obstacle/person distance (HC-SR04), and `inputs.world.senseMotion(...)` for motion cones (PIR).

### What a part can show and take

- **Limits:** `input_max_v` on a pin is the highest voltage before the part burns out. Use the absolute maximum from the
  datasheet.
- **Controls:** `controls` in `part.json` lists what a person can press, switch or turn during a run, with the spot on
  the model. A button can be held.
- **Lamps, moving pieces and dot screens:** return `visual: { kind: 'sensor', lamps, turns, dots, readings }`. `lamps.do`
  lights the model piece `light_do`, `turns.anim_stick` turns the piece `anim_stick`.
- **Drawing for the Breadboard view:** modules get one by themselves. A part with legs has its own in
  `apps/desktop/src/services/partSymbols.ts`.
- **A short name** for new copies: `apps/desktop/src/services/partPlacement.ts`.

### Pieces that are screwed onto each other

A piece of an arm, a door or a barrier has no pins. Its `part.json` says where it fits:

- `mount`: `header` (the kind of place it goes on, see `MOUNT_HEADERS` in `packages/parts/src/mounting.ts`), empty
  `headerPins`, `at` (the point of the piece that goes there) and `stops` (how far its joint turns, in degrees).
- `seats`: the places it has for others, each with `header`, `origin` and, if needed, `rotation`. `turns` marks the shaft of a
  gearbox, `hangs` a hinge that lets the piece hang straight down.
- `gear`: how many turns of the motor make one turn of the shaft. A part with `gear` and no seat for a motor has the motor
  inside, like the joint of the closed arm.
- `cable`: the wires that run through a hollow piece, each with its name on the piece below: `"J2_A1": "J3_A1"`. A part
  with `headerPins` on such a piece is wired inside, down to the first piece that has the pin.

The origin of a piece is at its bottom: that is how far an arm is lifted so that it stands on the table.

A board that runs through the WebAssembly layer also needs a row in `HAL_BOARDS` (`packages/esp32-hal/build.mjs` and
`esp32_hal.rs`), its pins in `packages/emulators/src/guest/halBoards.ts`, and a block in `Arduino.h`.

## 4. Register and test
1. Register the behaviour module in the default `PartBehaviourRegistry`, then run `node tools/pin-rows.mjs`: it reads the pin positions from the model, for breadboards and the Breadboard view.
2. `packages/parts/src/index.ts` auto-discovers `part.json`, `model.glb`, and `thumbnail.png` via `import.meta.glob`.
3. Add a headless Vitest test verifying:
   - `validatePartManifest(manifest)` passes with zero issues and zero unregistered property keys.
   - Behaviour inputs (pins, environment, world) produce expected outputs (pin drives, ADC voltages, pulses, visual state) and identical results after `reset()` with the same seed.
4. Run checks:
   ```sh
   npm test -w @skema/parts
   npm run lint
   npm run typecheck
   ```
