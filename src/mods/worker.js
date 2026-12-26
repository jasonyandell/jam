// Works out one sound mod, in a Worker that may not execute strings as code. A mod goes in, one bar of notes comes out.
import * as core from '@strudel/core';
import * as mini from '@strudel/mini';
import '@strudel/tonal';
import { read, work, VOCABULARY } from './script.js';
mini.miniAllStrings();

let pattern;
function load(code, book) {
  const playing = [], words = Object.create(null);
  for (const w of [...VOCABULARY.sound.calls, ...VOCABULARY.sound.names]) words[w] = core[w];
  const pat = code => { const p = work(read('sound', code), words, v => v instanceof core.Pattern); if (!(p instanceof core.Pattern)) throw new Error('a sound mod must be a pattern, like s("bd sd")'); return p; };
  // A song is a mod that plays other mods: arrange([4, mod("drums")], [8, stack(mod("drums"), mod("bass"))])
  words.mod = id => {
    if (typeof id !== 'string' || !Object.hasOwn(book, id)) throw new Error(`there is no layer called ${id}`);
    if (playing.includes(id)) throw new Error(`${id} ends up playing itself`);
    playing.push(id);
    try { return pat(book[id]); } finally { playing.pop(); }
  };
  pattern = pat(code);
}
const midi = v => typeof v === 'number' ? v : typeof v === 'string' ? core.noteToMidi(v) : 48;

self.onmessage = ({ data }) => {
  try {
    if (data.code !== undefined) load(data.code, data.book);
    const notes = [];
    for (const h of pattern.queryArc(data.bar, data.bar + 1)) {
      if (!h.whole || !h.hasOnset()) continue;
      const v = typeof h.value === 'object' && h.value ? h.value : { note: h.value };
      notes.push({ at: Number(h.whole.begin) - data.bar, dur: Number(h.duration), s: String(v.s ?? 'pluck'), note: midi(v.note ?? v.n), vel: Number(v.gain ?? 1) * Number(v.velocity ?? 1) });
      if (notes.length > 256) throw new Error('more than 256 notes in a bar');
    }
    self.postMessage({ ask: data.ask, notes });
  } catch (e) { self.postMessage({ ask: data.ask, error: String(e?.message ?? e) }); }
};
