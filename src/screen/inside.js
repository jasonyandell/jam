// Runs look mods: Hydra code, in its own sandboxed frame. It hears the room through hit(), loud() and bar().
import Hydra from 'hydra-synth';
const canvas = document.createElement('canvas'); document.body.append(canvas);
const size = () => { canvas.width = innerWidth; canvas.height = innerHeight; };
size();
const hydra = new Hydra({ canvas, detectAudio: false, makeGlobal: true, enableStreamCapture: false });
addEventListener('resize', () => hydra.setResolution(innerWidth, innerHeight));
const hits = {}; let level = 0, clock = { bar: 0, at: 0, ms: 2000 };
/** 1 when that sound (or layer) just played, fading to 0. */
self.hit = (name, fade = 0.3) => Math.max(0, 1 - Math.max(0, performance.now() - (hits[name] ?? -1e9)) / (fade * 1000));
/** How loud the room is, 0 to 1. */
self.loud = () => level;
/** Bars since the jam began, with the fraction. */
self.bar = () => clock.bar + (performance.now() - clock.at) / clock.ms;
addEventListener('message', ({ data: d, source }) => {
  if (source !== parent) return;
  if (d.hit) for (const name of d.hit) setTimeout(() => { hits[name] = performance.now(); }, d.inMs);
  if (d.clock) { clock = { ...d.clock, at: performance.now() }; level = level * 0.6 + d.level * 0.4; }
  if (d.code !== undefined) {
    try { hush(); if (d.code) new Function(d.code)(); parent.postMessage({ look: d.key }, '*'); }
    catch (e) { parent.postMessage({ look: d.key, error: String(e?.message ?? e) }, '*'); }
  }
});
parent.postMessage({ ready: 1 }, '*');
