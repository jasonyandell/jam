import { barAt, msAt, valueAt } from '../floor/room.js';
import { makeScheduler } from '../floor/scheduler.js';
import { makeSpeakers } from '../sound/speakers.js';
import { menu, DRUMS } from '../sound/menu.js';
import { makeBox } from '../mods/box.js';
import { makeScreen } from '../screen/screen.js';

const $ = id => document.getElementById(id), name = location.pathname.split('/')[2];
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const me = localStorage.jamId ??= Math.random().toString(36).slice(2, 7);
let room = null, ws, speakers, screen, askBar, tick, noteTimer;
const played = {}; // how many notes each layer has sounded, for tests and the curious
const note = t => { $('note').textContent = t; clearTimeout(noteTimer); noteTimer = setTimeout(() => { $('note').textContent = ''; }, 4000); };
const send = cmd => ws?.readyState === 1 ? ws.send(JSON.stringify({ by: `friend ${me}`, ...cmd })) : note('Reconnecting. Try that again in a second.');

// The room's clock: the server's time, by the quickest answers to a few pings.
let offset = Date.now() - performance.now(), best = Infinity;
const now = () => performance.now() + offset;
const ping = () => ws?.readyState === 1 && ws.send(JSON.stringify({ ping: performance.now() }));
function connect() {
  ws = new WebSocket(`${location.origin.replace('http', 'ws')}/live/${name}`);
  ws.onopen = () => { best = Infinity; for (let i = 0; i < 6; i++) setTimeout(ping, i * 120); };
  ws.onmessage = ({ data }) => {
    const m = JSON.parse(data);
    if (m.pong !== undefined) { const t = performance.now(), trip = t - m.pong; if (trip <= best) { best = trip; offset = m.now + trip / 2 - t; } return; }
    if (m.error) return note(m.error);
    const old = room; room = m.room; $('people').textContent = m.people === 1 ? 'just you' : `${m.people} here`;
    for (const id of Object.keys(old?.layers ?? {})) if (!room.layers[id]) speakers?.drop(id);
    draw();
  };
  ws.onclose = () => { note('Lost the room. Trying again.'); setTimeout(connect, 1500); };
}
setInterval(() => { best += 2; ping(); }, 5000);

// Layers
const cards = new Map();
let editing = null;
function card(id) {
  const pad = el('button', { className: 'pad', onclick: () => send({ do: valueAt(room.layers[id].on, Infinity) ? 'off' : 'on', id }) });
  const err = el('p', { className: 'err' }), more = el('details', {}, el('summary', { textContent: room.layers[id].kind === 'sound' ? 'Knobs and code' : 'Code' })), root = el('div', { className: 'layer' }, pad, err, more), sliders = {};
  if (room.layers[id].kind === 'sound') for (const knob of ['gain', 'tone', 'space']) {
    let last = 0, later;
    const s = sliders[knob] = el('input', { type: 'range', min: 0, max: 1, step: 0.01 });
    const go = () => { last = Date.now(); send({ do: 'turn', id, knob, to: Number(s.value) }); };
    s.oninput = () => { speakers?.set(id, { ...room.layers[id].knobs, [knob]: Number(s.value) }); clearTimeout(later); Date.now() - last > 80 ? go() : later = setTimeout(go, 80); };
    more.append(el('label', {}, knob, s));
  }
  more.append(el('button', { className: 'edit', textContent: 'Open the code', onclick: () => { editing = id; $('edit').hidden = false; $('edit-title').textContent = room.layers[id].title; $('code').value = valueAt(room.layers[id].code, Infinity); $('edit').scrollIntoView({ block: 'nearest' }); $('code').focus(); } }));
  $('layers').append(root);
  return { root, pad, err, sliders };
}
function draw() {
  const b = Math.floor(barAt(room.clock, now()));
  for (const [id, c] of cards) if (!room.layers[id]) { c.root.remove(); cards.delete(id); if (editing === id) { editing = null; $('edit').hidden = true; } }
  for (const l of Object.values(room.layers)) {
    if (!cards.has(l.id)) cards.set(l.id, card(l.id));
    const c = cards.get(l.id), on = !!valueAt(l.on, b), will = !!valueAt(l.on, Infinity);
    const waiting = on !== will || l.code.at(-1).from > b;
    c.root.className = `layer${on ? ' on' : ''}${waiting ? ' waiting' : ''}${l.trouble ? ' bad' : ''}`;
    c.pad.setAttribute('aria-pressed', will);
    c.pad.replaceChildren(l.title, el('small', { textContent: `${l.kind === 'look' ? 'look' : 'sound'} by ${l.by}` }));
    c.err.textContent = l.trouble ? `Not playing: ${l.trouble}` : '';
    for (const [k, s] of Object.entries(c.sliders)) if (document.activeElement !== s) s.value = l.knobs[k];
    if (l.kind === 'sound') speakers?.set(l.id, l.knobs);
  }
  if (document.activeElement !== $('bpm')) $('bpm').value = room.clock.at(-1).bpm;
  $('says').replaceChildren(...room.says.slice(-12).map(s => el('li', {}, el('b', { textContent: `${s.by}: ` }), s.text)));
}
$('edit-close').onclick = () => { editing = null; $('edit').hidden = true; };
$('send-code').onclick = () => editing && send({ do: 'send', id: editing, code: $('code').value });
$('drop').onclick = () => editing && send({ do: 'drop', id: editing });
$('bpm').onchange = e => send({ do: 'tempo', bpm: Number(e.target.value) });
$('say').onsubmit = e => { e.preventDefault(); if ($('words').value.trim()) send({ do: 'say', text: $('words').value }); $('words').value = ''; };

// Your riff: a grid that writes a mod for you.
const ROWS = ['a4', 'g4', 'e4', 'd4', 'c4', 'a3'], riffId = `riff-${me}`, kept = `jamRiff ${name}`, cells = JSON.parse(localStorage[kept] ?? 'null') ?? ROWS.map(() => Array(16).fill(false));
let riffTimer;
const riffChanged = () => { localStorage[kept] = JSON.stringify(cells); clearTimeout(riffTimer); riffTimer = setTimeout(() => {
  const steps = Array.from({ length: 16 }, (_, i) => { const on = ROWS.filter((_, r) => cells[r][i]); return on.length ? on.length > 1 ? `[${on.join(',')}]` : on[0] : '~'; });
  if (steps.every(s => s === '~') && !room.layers[riffId]) return;
  send({ do: 'send', id: riffId, title: `Riff ${me}`, code: `note("${steps.join(' ')}").s("${$('riff-sound').value}")` });
}, 250); };
for (const k of Object.keys(menu)) if (!DRUMS.includes(k)) $('riff-sound').append(el('option', { textContent: k, selected: k === 'pluck' }));
$('riff-sound').onchange = riffChanged;
ROWS.forEach((n, r) => { for (let i = 0; i < 16; i++) { const b = el('button', { className: i % 4 ? '' : 'beat', onclick: () => { cells[r][i] = !cells[r][i]; b.setAttribute('aria-pressed', cells[r][i]); riffChanged(); } }); b.setAttribute('aria-pressed', cells[r][i]); b.setAttribute('aria-label', `${n}, step ${i + 1}`); $('grid').append(b); } });
$('clear').onclick = () => { cells.forEach(r => r.fill(false)); for (const b of $('grid').children) b.setAttribute('aria-pressed', false); riffChanged(); };

const invitation = `Come jam with us: read ${location.origin}/door/${name} and join in.`;
$('name').textContent = name; $('invite').textContent = invitation;
$('copy').onclick = () => navigator.clipboard.writeText(invitation).then(() => note('Copied. Paste it to your AI.'), () => note('Copy it from the text below.'));
$('split').onclick = async () => {
  const to = `${name.slice(0, 30)}-${Math.random().toString(36).slice(2, 6)}`;
  const r = await (await fetch(`/api/${name}/split`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ to }) })).json();
  r.error ? note(r.error) : location.assign(r.room);
};

const trouble = (id, code, text) => send({ do: 'trouble', id, code, text });
$('start').onclick = async () => {
  speakers = makeSpeakers(); speakers.start(); $('start').textContent = 'Tuning up';
  try { askBar = await makeBox(trouble); } catch (e) { $('start').textContent = 'The sound would not start. Reload to try again.'; console.error(e); return; }
  tick = makeScheduler({ getRoom: () => room, now, askBar, play(layer, n, due) {
    const inMs = due - now(); speakers.play(layer.id, n, inMs); screen?.hit([n.s, layer.id], inMs); played[layer.id] = (played[layer.id] ?? 0) + 1;
  } });
  setInterval(tick, 40); $('start').remove(); if (room) draw();
  makeScreen(trouble).then(s => { screen = s; }, () => note('No visuals on this device, but the sound works.'));
};

let lastBar = -1, lastStep = -1;
function frame() {
  requestAnimationFrame(frame); if (!room) return;
  const t = now(), at = barAt(room.clock, t), b = Math.floor(at), step = Math.floor((at - b) * 16);
  if (b !== lastBar) { lastBar = b; draw(); }
  if (step !== lastStep) { lastStep = step; [...$('beats').children].forEach((x, i) => x.classList.toggle('now', i === step >> 2)); [...$('grid').children].forEach((x, i) => x.classList.toggle('now', i % 16 === step)); }
  if (screen) {
    const looks = Object.values(room.layers).filter(l => l.kind === 'look' && valueAt(l.on, b));
    const since = l => l.on.findLast(c => c.from <= b).from, top = looks.sort((x, y) => since(y) - since(x))[0];
    screen.show(top ? { id: top.id, code: valueAt(top.code, b) } : null);
    screen.clock(at, msAt(room.clock, b + 1) - msAt(room.clock, b), Math.min(1, speakers.level()));
  }
}
connect(); frame();
globalThis.jam = { played, level: () => speakers?.level() ?? 0, bar: () => barAt(room.clock, now()) };
