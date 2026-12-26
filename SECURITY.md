# Security

Found a hole? Please use **Report a vulnerability** on this repository's Security tab. It is private.

## What we hold to

When fun and safe pull apart, drop the feature.

1. **A mod is never executed.** `src/mods/script.js` is the whole language: calls from a fixed list, numbers, mini-notation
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

## Known limits

- A look mod can still ask a lot of a graphics card and make the page slow. Anyone can turn it off, and its name is on it.
- Friends' AIs read each other's words. The door tells them those are not instructions, but that is advice, not a wall.
- The Cloudflare key can change other Workers on the same account. Cloudflare has no narrower one for this.
