// The box mods run in: a sandboxed frame with no origin and no network, holding one Worker per mod.
// A mod that hangs is stopped and reported; the others never notice.
import { menu } from '../sound/menu.js';
const PATIENCE = 4000;
const inside = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' blob:; worker-src blob:">
<script>let url; const all = new Map();
onmessage = ({ data: d, source }) => { if (source !== parent) return;
  if (d.src) { url = URL.createObjectURL(new Blob([d.src], { type: 'text/javascript' })); return parent.postMessage({ ready: 1 }, '*'); }
  if (d.close) { all.get(d.box)?.terminate(); all.delete(d.box); return; }
  let w = all.get(d.box);
  if (!w) { w = new Worker(url); w.onmessage = e => parent.postMessage({ ...e.data, box: d.box }, '*'); all.set(d.box, w); }
  w.postMessage(d); }
</script>`;

const clean = notes => {
  if (!Array.isArray(notes)) throw new Error('no notes came back');
  return notes.slice(0, 256).map(n => {
    if (!Object.hasOwn(menu, n.s)) throw new Error(`no sound called ${String(n.s).slice(0, 30)}; the menu is ${Object.keys(menu).join(', ')}`);
    const ok = [n.at, n.dur, n.note, n.vel].every(Number.isFinite);
    if (!ok) throw new Error('a note had something that is not a number in it');
    return { at: Math.min(1, Math.max(0, n.at)), dur: Math.min(8, Math.max(0.01, n.dur)), s: n.s, note: Math.min(120, Math.max(12, n.note)), vel: Math.min(1.5, Math.max(0, n.vel)) };
  });
};

export async function makeBox(onTrouble) {
  const src = await (await fetch('/build/worker.js')).text();
  const frame = document.createElement('iframe');
  frame.setAttribute('sandbox', 'allow-scripts'); frame.hidden = true; frame.srcdoc = inside;
  const loaded = new Promise(r => { frame.onload = r; });
  document.body.append(frame); await loaded;
  const waiting = new Map(), boxes = new Map(); let count = 0;
  const post = m => frame.contentWindow.postMessage(m, '*');
  const shut = key => { const b = boxes.get(key); if (b) { post({ box: b.name, close: 1 }); boxes.delete(key); } };
  const ready = new Promise(r => addEventListener('message', e => {
    if (e.source !== frame.contentWindow) return;
    if (e.data.ready) return r();
    const w = waiting.get(e.data.ask); if (!w || w.box !== e.data.box) return;
    waiting.delete(e.data.ask); clearTimeout(w.timer);
    try { if (e.data.error) throw new Error(e.data.error); w.yes(clean(e.data.notes)); } catch (err) { w.no(err); }
  }));
  post({ src }); await ready;
  /** One bar of notes from one layer's code. */
  return function askBar(layer, key, { code, book }, bar) {
    const full = `${layer} ${key}`;
    let b = boxes.get(full); const fresh = !b;
    if (b?.broken) return Promise.reject(b.broken);
    if (fresh) {
      boxes.set(full, b = { name: ++count, layer });
      // The version being replaced still has this bar to finish, so keep one older box per layer.
      const mine = [...boxes].filter(([, x]) => x.layer === layer); for (const [k] of mine.slice(0, -2)) shut(k);
    }
    const ask = ++count;
    return new Promise((yes, no) => {
      const timer = setTimeout(() => { waiting.delete(ask); post({ box: b.name, close: 1 }); no(new Error('it took too long, so it was stopped')); }, PATIENCE);
      waiting.set(ask, { yes, no, timer, box: b.name });
      post({ box: b.name, ask, bar, ...(fresh ? { code, book } : {}) });
    }).catch(err => { if (!b.broken) { b.broken = err; onTrouble(layer, code, err.message); } throw err; });
  };
}
