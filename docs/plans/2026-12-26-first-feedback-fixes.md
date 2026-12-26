# Fixes from the owner's first try of 0.2.0

All three are in 0.3.0.

1. Parts on a breadboard stay in their holes when the board moves or turns; parts, wire ends and wire
   bends are easier to move. Bends made in 3D were never saved before. Check: `tools/check/seating.mjs`.
2. In a run, pointing at a button shows its name, in 3D and in the Breadboard view, and the keys of the
   LCD keypad shield are in the inspector.
3. The Breadboard view has a second, arranged layout, and can be copied or saved as a picture. Check:
   `tools/check/arranged.mjs`.

How the arranged layout works (`apps/desktop/src/services/arrangedLayout.ts`): parts that belong together
(`carriedParts`, mounts) are one piece. Pieces that are wired to each other form a group. In a group the
breadboards are in the middle, or the board with the most wires when there is none; the others stand in rows
above and below, on the side their wires go to. `wireLanes.ts` then finds a way for each wire on a grid of
half a hole. It only reads the project, so nothing moves in 3D and nothing is saved.

The pin order of ESP32, ESP8266, Nano, Pico and the logic chips in the Breadboard view now comes from their
3D models: `node tools/pin-rows.mjs` writes `pinRows.json`.
