// Runs the wild mods you agreed to run. Each gets a frame at another address with no origin of its own: it may use the
// network and make noise, but it cannot see this page, your sign-in, your camera or your files, or open windows.
// Nothing it sends back is trusted. One that stops answering is thrown out.
import { menu } from '../sound/menu.js';
const TRYING = 'jamWildTrying', QUIET = 6000, CHATTY = 400;
const finite = (v, lo, hi, or) => Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : or;

export function makeStage({ where, getCode, play, onTrouble, onChange }) {
  const running = new Map(), refused = new Map();
  // If this page froze while starting a mod, the mod is still named here after the reload. Do not walk into it again.
  const froze = sessionStorage.getItem(TRYING); if (froze) { refused.set(froze, 'It froze your page last time.'); sessionStorage.removeItem(TRYING); }
  const post = (r, m) => r.frame.contentWindow?.postMessage(m, '*');
  const stop = (id, why) => {
    const r = running.get(id); if (!r) return;
    running.delete(id); clearInterval(r.timer); r.root.remove(); if (sessionStorage.getItem(TRYING) === r.hash) sessionStorage.removeItem(TRYING);
    if (why) { refused.set(r.hash, why); onTrouble(id, r.hash, why); }
    onChange();
  };
  async function start({ id, hash, title, by, knobs, base }) {
    const frame = document.createElement('iframe'), root = document.createElement('section'), label = document.createElement('p');
    label.textContent = `${title}, wild code from ${by}`; root.className = 'card wild'; root.append(label, frame); frame.title = label.textContent;
    const r = { hash, frame, root, knobs, heard: performance.now(), count: 0, second: 0 }; running.set(id, r); onChange();
    let code; try { code = await getCode(hash); } catch (e) { return running.get(id) === r && stop(id, e.message); }
    if (running.get(id) !== r) return;
    r.code = code; r.base = base; r.heard = performance.now(); sessionStorage.setItem(TRYING, hash);
    frame.setAttribute('sandbox', 'allow-scripts'); frame.allow = "autoplay; fullscreen; camera 'none'; microphone 'none'; geolocation 'none'; display-capture 'none'; publickey-credentials-get 'none'; publickey-credentials-create 'none'; clipboard-read 'none'; payment 'none'; usb 'none'; serial 'none'; bluetooth 'none'; hid 'none'; midi 'none'";
    frame.referrerPolicy = 'no-referrer'; frame.src = `${WILD}/`; where.append(root);
    r.timer = setInterval(() => { if (performance.now() - r.heard > QUIET) stop(id, 'It stopped answering, so it was stopped.'); else post(r, { ping: 1 }); }, 1000);
  }
  addEventListener('message', e => {
    const found = [...running].find(([, r]) => r.frame.contentWindow && r.frame.contentWindow === e.source); if (!found) return;
    const [id, r] = found, d = e.data, t = performance.now(); if (!d || typeof d !== 'object') return;
    if (t - r.second > 1000) { r.second = t; r.count = 0; } if (++r.count > CHATTY) return r.count > CHATTY * 10 ? stop(id, 'It would not stop talking, so it was stopped.') : undefined;
    // The code is handed over once, to the empty page we opened. Whatever the frame turns into later gets nothing.
    if (d.hello && r.code) { post(r, { code: r.code, base: r.base, knobs: r.knobs }); r.code = null; }
    if (d.started || d.pong) { r.heard = t; if (d.pong && sessionStorage.getItem(TRYING) === r.hash) sessionStorage.removeItem(TRYING); }
    if (typeof d.broke === 'string' && !r.broke) { r.broke = true; onTrouble(id, r.hash, d.broke.slice(0, 200)); }
    const n = d.play; if (n && typeof n === 'object' && typeof n.s === 'string' && Object.hasOwn(menu, n.s))
      play(id, { s: n.s, note: finite(n.note, 12, 120, 60), dur: finite(n.dur, 0.01, 8, 0.3), vel: finite(n.vel, 0, 1.5, 1) }, finite(n.inMs, 0, 4000, 0));
  });
  return {
    running, refused,
    /** Make what is running match what should be: [{ id, hash, title, by, knobs, base }]. */
    show(wanted) {
      const by = new Map(wanted.map(w => [w.id, w]));
      for (const [id, r] of running) if (by.get(id)?.hash !== r.hash) stop(id);
      for (const w of wanted) {
        const r = running.get(w.id);
        if (!r) { if (!refused.has(w.hash)) start(w); }
        else if (JSON.stringify(r.knobs) !== JSON.stringify(w.knobs)) { r.knobs = w.knobs; post(r, { knobs: w.knobs }); }
      }
    },
    clock(bar, ms) { for (const r of running.values()) post(r, { clock: { bar, ms } }); },
    note(note) { for (const [id, r] of running) if (id !== note.layer) post(r, { note }); },
  };
}
