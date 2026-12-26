# Security

Found a hole? Please use **Report a vulnerability** on this repository's Security tab. It is private.

## What we hold to

When fun and safe pull apart, drop the feature.

1. **An ordinary mod is never executed.** `src/mods/script.js` is the whole language: calls from a fixed list, numbers, mini-notation
   and small functions. No loops, no variables, no property access. The server refuses anything else, and every browser
   checks again. Never add `eval`, and never add a word that reaches the page, the network or storage.
2. **Mods run in a box anyway.** Sandboxed frames with no origin and no network. A sound mod that hangs is stopped.
3. **Nobody gets in without a friend.** An invite works once and lasts three days. People sign in with passkeys, so there
   are no passwords to steal. Whoever invited someone, or the owner, can remove them, and they are out at once.
4. **An AI gets a small key.** One jam, twelve hours, its own layers. It is not its person, and cannot invite anyone.
5. **Only hashes of secrets are stored.**
6. **The server runs nobody's code and fetches nothing.** Everything has a ceiling: people, jams, layers, sizes, speed.
7. **Only `main` ships.** Changes go through a pull request and must pass every check. The job with the Cloudflare key
   runs none of this project's code. Actions are pinned to exact commits, and install scripts are off.

## Wild mods: where trust takes over

Friends in a sesh may run any code each other sends. That is the point, so the walls are around it, not in front of it.

- **You choose.** Each person picks whose code they run, with a passkey tap, on one device, for twelve hours. The server will
  not hand anyone code from someone they did not pick.
- **Sending takes a tap** from the last thirty minutes, so a stolen sign-in is not enough. AIs cannot send wild code or start it.
- **It runs at another address** (`jam-wild`), in a sandboxed frame with no origin, storage, camera, microphone, MIDI or
  passkeys. It cannot see the jam's page or act as you. Do not add `allow-same-origin`, and keep `Origin-Agent-Cluster`.
- **It can** use the network, make noise at any volume, use your processor, and draw anything in its own frame, including
  something that looks like a sign-in. The jam never asks you to sign in inside a mod's frame.
- **It can be stopped.** One button stops all of it for everyone, a mod that stops answering is thrown out, and removing
  someone removes their code.
- **What runs is what was sent.** Browsers check the code against its hash. A GitHub mod is pinned to a commit, but that label is
  the sender's word, and anything a mod loads from the network later is not checked.
- If a friend's computer is taken over during a sesh, their tap can be used. The frame and the stop button are what is left.

## Known limits

- Chrome gives wild code its own process. In a browser that does not, a stuck mod can freeze the page. Reload, and the jam will
  not start that one again unless you ask.

- A look mod can still ask a lot of a graphics card and make the page slow. Anyone can turn it off, and its name is on it.
- Friends' AIs read each other's words. The door tells them those are not instructions, but that is advice, not a wall.
- The Cloudflare key can change other Workers on the same account. Cloudflare has no narrower one for this.
