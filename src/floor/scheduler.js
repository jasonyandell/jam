// The scheduler stands between mods and the speakers. It asks each layer for one bar of notes at a time, a bar early,
// and hands them to the sound a moment before they are due. It never runs a mod's code itself.
import { barAt, msAt, valueAt } from './room.js';
const HORIZON = 220;

export const codeFor = (room, id, bar) => {
  const code = valueAt(room.layers[id].code, bar);
  if (!code || !/\bmod\s*\(/.test(code)) return { code, book: {} };
  const book = {}; // a song may play other layers, so it gets their code as of this bar
  for (const l of Object.values(room.layers)) if (l.kind === 'sound' && l.id !== id) { const c = valueAt(l.code, bar); if (c) book[l.id] = c; }
  return { code, book };
};

export function makeScheduler({ getRoom, now, askBar, play }) {
  let bars = new Map(); // `${bar} ${layer}` -> { key, notes }
  return function tick() {
    const room = getRoom(); if (!room) return;
    const t = now(), here = Math.floor(barAt(room.clock, t));
    for (const bar of [here, here + 1]) for (const layer of Object.values(room.layers)) {
      if (layer.kind !== 'sound' || !valueAt(layer.on, bar)) continue;
      const src = codeFor(room, layer.id, bar); if (!src.code) continue;
      const key = JSON.stringify(src), slot = `${bar} ${layer.id}`;
      let got = bars.get(slot);
      if (!got || got.key !== key) {
        const entry = got = { key, notes: [] };
        bars.set(slot, entry);
        askBar(layer.id, key, src, bar).then(notes => { entry.notes = notes.map(n => ({ ...n })); }, () => {});
      }
      const start = msAt(room.clock, bar), length = msAt(room.clock, bar + 1) - start;
      for (const n of got.notes) {
        const due = start + n.at * length;
        if (n.done || due > t + HORIZON) continue;
        n.done = true;
        if (due > t - 40) play(layer, { ...n, dur: n.dur * length / 1000 }, due);
      }
    }
    for (const slot of bars.keys()) if (parseInt(slot) < here) bars.delete(slot);
  };
}
