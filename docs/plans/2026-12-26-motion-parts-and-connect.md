# Motors, relays and connecting parts: version 0.5.0

Asked for after 0.4.2: stepper motors, their drivers, more relay modules and more parts that work, as a base for a robot
arm example; and an option that connects two parts which fit, because lining a shield up with its board by hand is hard.

## Connecting parts

- Put a part next to one it fits and Skema asks "Connect Relay shield to Uno?". **Connect** plugs it in, **Not now** stops
  the question for that pair. One undo takes it off again.
- The side panel of a part lists what it fits, wherever that is in the room, one button each ("Fits together").
- A shield, HAT or base board is mounted. A motor or servo gets the wires of its plug, in the colours of the real cable,
  on the first free socket.
- `services/connectOffers.ts` finds the pairs, from the mount headers and from `plug` and `sockets` in `part.json`.
  `stores/connect.ts` decides when to ask. Nothing is offered while the simulation runs.

## Parts

39 new parts, and new models of the 28BYJ-48, the ULN2003 board and the 2-channel relay after the owner's pictures.

| Group | Parts |
|---|---|
| Stepper motors | 28BYJ in the shapes A, B, C and D; NEMA 17 short, normal and long |
| Drivers | small ULN2003 board, A4988, DRV8825, TB6600, TB6612, PCA9685 servo board, CNC shield V3 |
| Relays | 4 and 8 channels, solid state, bare SRD-05VDC |
| Motion | continuous servo, N20 gear motor, electromagnet |
| Sensors | flex, force, AS5600 angle, QMC5883L compass, MAX6675 thermocouple, MLX90614 infrared heat, GP2Y0A21 distance, RCWL-0516 radar, optical and mechanical end stop, DS3231 clock, capacitive soil |
| Input | arcade button, rocker switch, emergency stop, 1x4 keypad |
| Output | eight-digit display (MAX7219), RGB module |

## How the steppers work

A driver counts the edges on its STEP pin with their exact time, so no step is lost at the end of a slice of the
simulation. Its coils move by less than two full steps in a millisecond and make up for steps that come close together; a
motor that is asked for more than about 1875 full steps a second stands still, as a real one does without a slow start.

## Limits

- Motors turn, but do not push other parts yet: a shaft is not joined to anything. The robot arm needs that.
- The microstep jumpers of the CNC shield are one setting for all four drivers.
- The 32K pin of the DS3231 gives no signal.
