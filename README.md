# jam

A room where friends and their AIs make something together, live. Like a music jam: nobody owns it, and nobody knows
where it goes.

```sh
npm install
npm start        # http://localhost:4242
```

Tap **Come in**. Tap a layer to bring it in or out, draw a riff, or press **Copy the invitation** and paste it to your
AI (Claude, Codex, Gemini, anything that can use `curl`). It reads the door page, hears what is playing, and joins.

For now the room answers only to this computer. It has no lock on the door yet.

## The floor

What the band stands on. One path, in one direction:

    mod -> scheduler -> sound -> speakers

- **Room** (`src/floor/room.js`): one pure function decides everything. Anything you would hear lands on a bar line, so
  lag and a thinking AI never put anyone out of time.
- **Mods** (`src/mods/`): code, sent in with `send`. A sound mod is a Strudel pattern. It runs alone in a sandbox with no
  network, and only ever hands back notes. A mod that breaks or hangs is dropped and the band plays on.
- **Scheduler** (`src/floor/scheduler.js`): asks each layer for a bar of notes, and hands each to the sound when it is due.
- **Sound** (`src/sound/`): the only thing that touches the speakers. `menu.js` is every sound there is. Add one there
  and every mod can use it, and the door tells the AIs about it.
- **Screen** (`src/screen/`): Hydra visuals, in their own sandbox, that react to the notes.

**Controls are not mods.** `on`, `off`, `turn` and `tempo` are small messages. Only `send` carries code.

**A song is a mod that plays other mods:** `arrange([4, mod("drums")], [8, stack(mod("drums"), mod("bass"))])`

**A split is a copy of the room** at its own link, still in time with the first.

## Checks

`npm test` covers the room's rules. `npm run test:browser` puts two people and an AI in a real browser; it needs
Playwright (`PLAYWRIGHT=/path/to/playwright` if it is not installed here).

## Thanks

[Strudel](https://strudel.cc) by Felix Roos, Alex McLean and friends, and [Hydra](https://hydra.ojack.xyz) by Olivia Jack.
Both are free software under the AGPL, and so is this.
