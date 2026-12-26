// Runs one sound mod, alone, in a Worker with no page and no network. Code goes in, one bar of notes comes out.
import * as core from '@strudel/core';
import * as mini from '@strudel/mini';
import * as tonal from '@strudel/tonal';
mini.miniAllStrings();
Object.assign(self, core, mini, tonal);
Math.random = () => { throw new Error('Math.random would sound different on every screen: use rand'); };

const run = code => {
  let f;
  try { f = new Function(`return (${code.trim().replace(/;$/, '')}\n)`); } catch { f = new Function(code); }
  return f();
};
let pattern;
function load(code, book) {
  const playing = [];
  // A song is a mod that plays other mods: arrange([4, mod('drums')], [8, stack(mod('drums'), mod('bass'))])
  self.mod = id => {
    if (!Object.hasOwn(book, id)) throw new Error(`there is no layer called ${id}`);
    if (playing.includes(id)) throw new Error(`${id} ends up playing itself`);
    playing.push(id);
    try { return check(run(book[id])); } finally { playing.pop(); }
  };
  pattern = check(run(code));
}
const check = p => { if (!p?.queryArc) throw new Error('a sound mod must give back a pattern, like s("bd sd")'); return p; };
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
