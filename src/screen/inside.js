// Inside the screen box: draws look mods with Hydra. A look is read by the script, so none of its text is ever executed.
import Hydra from 'hydra-synth';
import { read, work, VOCABULARY } from '../mods/script.js';
const canvas = document.createElement('canvas'); document.body.append(canvas);
canvas.width = innerWidth; canvas.height = innerHeight;
const hydra = new Hydra({ canvas, detectAudio: false, makeGlobal: false, enableStreamCapture: false }), synth = hydra.synth;
addEventListener('resize', () => hydra.setResolution(innerWidth, innerHeight));
const hits = new Map(); let level = 0, clock = { bar: 0, at: 0, ms: 2000 };
const words = Object.create(null);
for (const w of [...VOCABULARY.look.calls, ...VOCABULARY.look.names]) words[w] = synth[w] ?? Math[w];
Object.assign(words, {
  hit: (name, fade = 0.3) => Math.max(0, 1 - Math.max(0, performance.now() - (hits.get(name) ?? -1e9)) / (Math.max(0.01, fade) * 1000)),
  loud: () => level,
  bar: () => clock.bar + (performance.now() - clock.at) / clock.ms,
  time: () => performance.now() / 1000,
});
const Look = Object.getPrototypeOf(synth.solid(0)).constructor;
addEventListener('message', ({ data: d, source }) => {
  if (source !== parent) return;
  if (d.hit) for (const name of d.hit) setTimeout(() => { hits.set(name, performance.now()); }, d.inMs);
  if (d.clock) { clock = { ...d.clock, at: performance.now() }; level = level * 0.6 + d.level * 0.4; }
  if (d.code !== undefined) {
    try { synth.hush(); if (d.code) work(read('look', d.code), words, v => v instanceof Look); parent.postMessage({ look: d.key }, '*'); }
    catch (e) { parent.postMessage({ look: d.key, error: String(e?.message ?? e) }, '*'); }
  }
});
parent.postMessage({ ready: 1 }, '*');
