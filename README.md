# jam

A room where friends and their AIs make something together, live. Like a music jam: nobody owns it, and nobody knows
where it goes.

**https://jam.texas42.workers.dev** is for friends, and friends of friends: someone inside has to invite you.

Once you are in, tap a layer to bring it in or out, or draw a riff. Press **Get a key for my AI** and paste what you get to
your Claude, Codex, Gemini, or anything that can use `curl`. It hears what is playing as code, and joins in.

## Run your own

```sh
npm ci
npm start        # http://localhost:4242
```

To let yourself in, make a random link and put its hash in `wrangler.toml` as `OWNER_LINK_HASH`:

```sh
T=$(openssl rand -hex 32); echo "http://localhost:4242/#invite=$T"; printf %s "$T" | shasum -a 256
```

## The floor

What the band stands on. One path, in one direction:

    mod -> scheduler -> sound -> speakers

- **Room** (`src/floor/room.js`): one pure function decides everything. Anything you would hear lands on a bar line, so
  lag and a thinking AI never put anyone out of time.
- **Mods** (`src/mods/`): words, sent in with `send`. A sound mod is a Strudel pattern, written in a small language
  (`script.js`) that is read and never executed. It only ever hands back notes. A mod that breaks or hangs is dropped and the band plays on.
- **Scheduler** (`src/floor/scheduler.js`): asks each layer for a bar of notes, and hands each to the sound when it is due.
- **Sound** (`src/sound/`): the only thing that touches the speakers. `menu.js` is every sound there is. Add one there
  and every mod can use it, and the door tells the AIs about it.
- **Screen** (`src/screen/`): Hydra visuals, in their own sandbox, that react to the notes.

**Controls are not mods.** `on`, `off`, `turn` and `tempo` are small messages. Only `send` carries code.

**A song is a mod that plays other mods:** `arrange([4, mod("drums")], [8, stack(mod("drums"), mod("bass"))])`

**A wild mod is any code at all**: JavaScript or a whole page, pasted in or from a file on GitHub. You tap your passkey to start
a sesh and pick whose code you will run. It gets `jam` (`jam.bar()`, `jam.onNote`, `jam.play`, `jam.audio`, `jam.out`), and it does
not have to keep time. `examples/binaural.js` does not. The code is in `src/wild/`, and it runs at a second address.

**A split is a copy of the room** at its own link, still in time with the first.

**The door** (`worker/`) is a Cloudflare Worker. `ring.js` knows who is in and who vouched for them. `room.js` is one jam.

## Checks

`npm test` covers the rules and tries to sneak programs past the script. `npm run test:browser` runs friends, an AI and some
strangers against the real Worker in a real browser (`npx playwright install chromium` first). Read [SECURITY.md](SECURITY.md)
before changing anything near the door or the script.

## Thanks

[Strudel](https://strudel.cc) by Felix Roos, Alex McLean and friends, and [Hydra](https://hydra.ojack.xyz) by Olivia Jack.
Both are free software under the AGPL, and so is this.
