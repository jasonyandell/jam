import { barAt, msAt, valueAt } from '../floor/room.js';
import { startAuthentication, startRegistration } from '@simplewebauthn/browser';
import { makeScheduler } from '../floor/scheduler.js';
import { makeSpeakers } from '../sound/speakers.js';
import { menu, DRUMS } from '../sound/menu.js';
import { makeBox } from '../mods/box.js';
import { makeStage } from '../wild/stage.js';
import { fromGitHub } from '../wild/github.js';
import { makeScreen } from '../screen/screen.js';

const $ = id => document.getElementById(id), name = location.pathname.split('/')[2] || 'main';
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
let room = null, ws, speakers, screen, askBar, tick, noteTimer;
const played = {}; // how many notes each layer has sounded, for tests and the curious
const note = t => { $('note').textContent = t; clearTimeout(noteTimer); noteTimer = setTimeout(() => { $('note').textContent = ''; }, 4000); };
const send = cmd => ws?.readyState === 1 ? ws.send(JSON.stringify(cmd)) : note('Reconnecting. Try that again in a second.');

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
  ws.onclose = e => { if (e.code === 4001) return location.reload(); note('Lost the room. Trying again.'); setTimeout(connect, 1500); };
}
setInterval(() => { best += 2; ping(); }, 60000);

// Layers
const cards = new Map();
let editing = null;
function card(id) {
  const pad = el('button', { className: 'pad', onclick: () => send({ do: valueAt(room.layers[id].on, Infinity) ? 'off' : 'on', id }) });
  const err = el('p', { className: 'err' }), more = el('details', {}, el('summary', { textContent: { sound: 'Knobs and code', look: 'Code', wild: 'Knobs and source' }[room.layers[id].kind] })), root = el('div', { className: 'layer' }, pad, err, more), sliders = {};
  if (room.layers[id].kind !== 'look') for (const knob of ['gain', 'tone', 'space']) {
    let last = 0, later;
    const s = sliders[knob] = el('input', { type: 'range', min: 0, max: 1, step: 0.01 });
    const go = () => { last = Date.now(); send({ do: 'turn', id, knob, to: Number(s.value) }); };
    s.oninput = () => { speakers?.set(id, { ...room.layers[id].knobs, [knob]: Number(s.value) }); clearTimeout(later); Date.now() - last > 80 ? go() : later = setTimeout(go, 80); };
    more.append(el('label', {}, knob, s));
  }
  if (room.layers[id].kind === 'wild') more.append(wildSource(id));
  else more.append(el('button', { className: 'edit', textContent: 'Open the code', onclick: () => { editing = id; $('edit').hidden = false; $('edit-title').textContent = room.layers[id].title; $('code').value = valueAt(room.layers[id].code, Infinity); $('edit').scrollIntoView({ block: 'nearest' }); $('code').focus(); } }));
  $('layers').append(root);
  return { root, pad, err, sliders, hash: room.layers[id].code.at(-1).value };
}
function draw() {
  const b = Math.floor(barAt(room.clock, now()));
  for (const [id, c] of cards) if (!room.layers[id]) { c.root.remove(); cards.delete(id); if (editing === id) { editing = null; $('edit').hidden = true; } }
  for (const l of Object.values(room.layers)) {
    // A new version of a wild mod may come from somewhere else, so its card is made afresh.
    if (l.kind === 'wild' && cards.has(l.id) && cards.get(l.id).hash !== l.code.at(-1).value) { cards.get(l.id).root.remove(); cards.delete(l.id); }
    if (!cards.has(l.id)) cards.set(l.id, card(l.id));
    const c = cards.get(l.id), on = !!valueAt(l.on, b), will = !!valueAt(l.on, Infinity);
    const waiting = on !== will || l.code.at(-1).from > b;
    c.root.className = `layer${on ? ' on' : ''}${waiting ? ' waiting' : ''}${l.trouble ? ' bad' : ''}`;
    c.pad.setAttribute('aria-pressed', will);
    c.pad.replaceChildren(l.title, el('small', { textContent: `${l.kind} by ${l.by}` }));
    c.err.textContent = l.trouble ? `Not playing: ${l.trouble}` : l.kind === 'wild' && will ? wildWhy(l) : '';
    for (const [k, s] of Object.entries(c.sliders)) if (document.activeElement !== s) s.value = l.knobs[k];
    if (l.kind !== 'look') speakers?.set(l.id, l.knobs);
  }
  showWild();
  if (document.activeElement !== $('bpm')) $('bpm').value = room.clock.at(-1).bpm;
  $('says').replaceChildren(...room.says.slice(-12).map(s => el('li', {}, el('b', { textContent: `${s.by}: ` }), s.text)));
}
$('edit-close').onclick = () => { editing = null; $('edit').hidden = true; };
$('send-code').onclick = () => editing && send({ do: 'send', id: editing, code: $('code').value });
$('drop').onclick = () => editing && send({ do: 'drop', id: editing });
$('bpm').onchange = e => send({ do: 'tempo', bpm: Number(e.target.value) });
$('say').onsubmit = e => { e.preventDefault(); if ($('words').value.trim()) send({ do: 'say', text: $('words').value }); $('words').value = ''; };

// Your riff: a grid that writes a mod for you.
const ROWS = ['a4', 'g4', 'e4', 'd4', 'c4', 'a3'], riffId = `riff-${localStorage.jamId ??= crypto.randomUUID().slice(0, 6)}`, kept = `jamRiff ${name}`, cells = JSON.parse(localStorage[kept] ?? 'null') ?? ROWS.map(() => Array(16).fill(false));
let riffTimer;
const riffChanged = () => { localStorage[kept] = JSON.stringify(cells); clearTimeout(riffTimer); riffTimer = setTimeout(() => {
  const steps = Array.from({ length: 16 }, (_, i) => { const on = ROWS.filter((_, r) => cells[r][i]); return on.length ? on.length > 1 ? `[${on.join(',')}]` : on[0] : '~'; });
  if (steps.every(s => s === '~') && !room.layers[riffId]) return;
  send({ do: 'send', id: riffId, title: `${myName}'s riff`, code: `note("${steps.join(' ')}").s("${$('riff-sound').value}")` });
}, 250); };
for (const k of Object.keys(menu)) if (!DRUMS.includes(k)) $('riff-sound').append(el('option', { textContent: k, selected: k === 'pluck' }));
$('riff-sound').onchange = riffChanged;
ROWS.forEach((n, r) => { for (let i = 0; i < 16; i++) { const b = el('button', { className: i % 4 ? '' : 'beat', onclick: () => { cells[r][i] = !cells[r][i]; b.setAttribute('aria-pressed', cells[r][i]); riffChanged(); } }); b.setAttribute('aria-pressed', cells[r][i]); b.setAttribute('aria-label', `${n}, step ${i + 1}`); $('grid').append(b); } });
$('clear').onclick = () => { cells.forEach(r => r.fill(false)); for (const b of $('grid').children) b.setAttribute('aria-pressed', false); riffChanged(); };

const ask = async (path, body) => { const r = await fetch(`/api/${path}`, body && { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); const m = await r.json(); if (m.error) throw new Error(m.error); return m; };
const does = (id, f) => { $(id).onclick = async () => { $(id).disabled = true; try { await f(); } catch (e) { note(e.message); } $(id).disabled = false; }; };
const offer = (box, words, said) => { box.value = words; box.hidden = false; navigator.clipboard?.writeText(words).then(() => note(said), () => {}); };
$('name').textContent = name;
does('copy', async () => {
  const { token, hours } = await ask('key', { room: name });
  offer($('invite'), `Come jam with us. Read this first, then join in:\n\ncurl -s ${location.origin}/door/${name} -H 'Authorization: Bearer ${token}'\n\nThe key is for this one jam and lasts ${hours} hours. Use it for nothing else, and do not post it anywhere.`, 'Copied. Paste it to your AI.');
});
does('ask', async () => offer($('ask-link'), (await ask('invite', {})).link, 'Copied. It works once, for three days.'));
does('logout', async () => { await ask('logout', {}); location.reload(); });
// The sesh: whose wild code you run tonight. The server keeps it and will not hand you code you did not agree to.
let stage = null, sesh = null, myId = null, folk = [], seshTimer;
const runs = l => !!sesh && sesh.until > now() && (l.owner === myId || sesh.trusts.includes(l.owner));
const wildWhy = l => !sesh ? 'Not running here. Tap in to the sesh first.' : !runs(l) ? `Not running here. You did not pick ${l.by} for this sesh.` : stage?.refused.get(valueAt(l.code, Infinity)) ?? '';
function wildSource(id) {
  const l = room.layers[id], s = l.source, box = el('div');
  if (s) box.append(el('a', { href: `https://github.com/${s.owner}/${s.repo}/blob/${s.commit}/${s.path}`, target: '_blank', rel: 'noopener noreferrer', textContent: `${s.owner}/${s.repo} at ${s.commit.slice(0, 7)}` }));
  if (s && l.owner === myId) box.append(' ', el('button', { className: 'edit', textContent: 'Pull the latest', onclick: () => sendWild(id, l.title, () => fromGitHub(`https://github.com/${s.owner}/${s.repo}/blob/${s.ref}/${s.path}`)).catch(e => note(e.message)) }));
  box.append(' ', el('button', { className: 'edit', textContent: 'Remove layer', onclick: () => send({ do: 'drop', id }) }));
  box.append(' ', el('button', { className: 'edit', textContent: 'Try again here', onclick: () => { stage?.refused.delete(valueAt(room.layers[id].code, Infinity)); draw(); } }));
  return box;
}
function showWild() {
  const wild = Object.values(room.layers).filter(l => l.kind === 'wild'), b = Math.floor(barAt(room.clock, now()));
  $('stop').hidden = !wild.some(l => valueAt(l.on, Infinity));
  stage?.show(wild.filter(l => valueAt(l.on, b) && valueAt(l.code, b) && runs(l)).map(l => ({ id: l.id, hash: valueAt(l.code, b), title: l.title, by: l.by, knobs: l.knobs,
    base: l.source ? `https://cdn.jsdelivr.net/gh/${l.source.owner}/${l.source.repo}@${l.source.commit}/${l.source.path.split('/').slice(0, -1).map(p => `${p}/`).join('')}` : '' })));
}
function setSesh(s) {
  sesh = s; clearTimeout(seshTimer); if (sesh) seshTimer = setTimeout(() => setSesh(null), Math.min(2 ** 31 - 1, Math.max(0, sesh.until - now())));
  $('sesh-end').hidden = !sesh; $('wild-send').hidden = !sesh; $('sesh-go').textContent = sesh ? 'Tap in again' : 'Tap in';
  $('sesh-words').textContent = sesh ? `You are in until ${new Date(sesh.until).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}, running wild code from ${sesh.trusts.length ? folk.filter(p => sesh.trusts.includes(p.id)).map(p => p.name).join(', ') || 'friends' : 'nobody but you'}.`
    : 'Wild mods are any code at all. Pick whose code you will run tonight, then tap your passkey. It lasts 12 hours, and only on this device.';
  $('trusts').replaceChildren(...folk.filter(p => !p.you).map(p => el('label', {}, el('input', { type: 'checkbox', value: p.id, checked: !!sesh?.trusts.includes(p.id) }), ` Run whatever ${p.name} sends`)));
  if (room) draw();
}
async function tapIn() {
  const trusts = [...$('trusts').querySelectorAll('input:checked')].map(i => i.value);
  setSesh(await ask('sesh/finish', { trusts, response: await startAuthentication({ optionsJSON: await ask('sesh/begin', {}) }) }));
}
async function sendWild(id, title, getCode) {
  const { code, source } = await getCode();
  if (!sesh || now() > sesh.sendUntil) await tapIn();
  const r = await ask(`wild/${name}`, { id, title, code, source }); note(`Coming in at bar ${r.comesInAtBar}.`);
}
does('sesh-go', tapIn); does('sesh-end', async () => { await ask('sesh/end', {}); setSesh(null); });
$('stop').onclick = () => send({ do: 'stop' });
$('wild-example').onclick = () => { $('wild-name').value = 'binaural'; $('wild-link').value = ''; $('wild-code').value = BINAURAL; };
does('wild-go', async () => {
  const title = $('wild-name').value.trim(), id = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^[^a-z]+|-+$/g, '').slice(0, 40), link = $('wild-link').value.trim();
  if (!id) throw new Error('Give it a name.');
  await sendWild(id, title, async () => link ? fromGitHub(link) : { code: $('wild-code').value });
});
async function friends() {
  const { people } = await ask('people'); folk = people; setSesh(sesh);
  $('friends').replaceChildren(...people.map(p => el('li', {}, `${p.name}${p.you ? ' (you)' : ''}${p.by ? `, invited by ${p.by}` : ''} `, ...(p.canRemove ? [el('button', { textContent: 'Remove', onclick: async () => {
    if (!confirm(`Remove ${p.name}? They and their AIs are out right away.`)) return; try { await ask('people/remove', { id: p.id }); await friends(); } catch (e) { note(e.message); } } })] : []))));
}
does('split', async () => location.assign((await ask('split', { from: name, to: `${name.slice(0, 30)}-${crypto.randomUUID().slice(0, 4)}` })).room));

const trouble = (id, code, text) => send({ do: 'trouble', id, code, text });
$('start').onclick = async () => {
  speakers = makeSpeakers(); speakers.start(); $('start').textContent = 'Tuning up';
  try { askBar = await makeBox(trouble); } catch (e) { $('start').textContent = 'The sound would not start. Reload to try again.'; console.error(e); return; }
  tick = makeScheduler({ getRoom: () => room, now, askBar, play(layer, n, due) {
    const inMs = due - now(); speakers.play(layer.id, n, inMs); screen?.hit([n.s, layer.id], inMs); stage?.note({ s: n.s, layer: layer.id, note: n.note, dur: n.dur, vel: n.vel, inMs }); played[layer.id] = (played[layer.id] ?? 0) + 1;
  } });
  stage = makeStage({ where: $('stage'), onTrouble: trouble, onChange: () => room && draw(), play: (id, n, inMs) => { speakers.play(id, n, inMs); played[id] = (played[id] ?? 0) + 1; }, async getCode(h) {
    const r = await fetch(`/api/wild/${name}?h=${h}`); if (!r.ok) throw new Error((await r.json()).error);
    const code = await r.text(), got = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(code)))].map(b => b.toString(16).padStart(2, '0')).join('');
    if (got !== h) throw new Error('That is not the code that was sent.'); return code;
  } });
  setInterval(tick, 40); $('start').remove(); if (room) draw();
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return note('Visuals are off, because this device asks for less motion.');
  makeScreen(trouble).then(s => { screen = s; }, () => note('No visuals on this device, but the sound works.'));
};

let lastBar = -1, lastStep = -1, lastClock = 0;
function frame() {
  requestAnimationFrame(frame); if (!room) return;
  const t = now(), at = barAt(room.clock, t), b = Math.floor(at), step = Math.floor((at - b) * 16);
  if (b !== lastBar) { lastBar = b; draw(); }
  if (step !== lastStep) { lastStep = step; [...$('beats').children].forEach((x, i) => x.classList.toggle('now', i === step >> 2)); [...$('grid').children].forEach((x, i) => x.classList.toggle('now', i % 16 === step)); }
  if (stage?.running.size && t - lastClock > 50) { lastClock = t; stage.clock(at, msAt(room.clock, b + 1) - msAt(room.clock, b)); }
  if (screen) {
    const looks = Object.values(room.layers).filter(l => l.kind === 'look' && valueAt(l.on, b));
    const since = l => l.on.findLast(c => c.from <= b).from, top = looks.sort((x, y) => since(y) - since(x))[0];
    screen.show(top ? { id: top.id, code: valueAt(top.code, b) } : null);
    screen.clock(at, msAt(room.clock, b + 1) - msAt(room.clock, b), Math.min(1, speakers.level()));
  }
}

// The lobby. An invite rides after the # so it is never sent in a web address, and leaves the address bar at once.
let myName = null;
async function arrive() {
  const invite = /^#invite=([0-9a-f]{64})$/.exec(location.hash)?.[1];
  if (location.hash) history.replaceState(null, '', location.pathname);
  const me = await ask('me');
  if (me.name) {
    myName = me.name; myId = me.id; sesh = me.sesh; offset = me.now - performance.now(); $('room').hidden = false; $('start').hidden = false; connect(); frame(); friends().catch(() => {});
    $('rooms').replaceChildren('Jams: ', ...me.rooms.flatMap(r => [el('a', { href: `/r/${r}`, textContent: r }), ' ']));
    return;
  }
  $('lobby').hidden = false; $('join').hidden = !invite;
  $('lobby-words').textContent = invite ? 'You have been invited. Pick a name and make a passkey: no email, no password.' : 'This is a jam among friends. If you have been here before, use your passkey. If not, ask one of us for an invite.';
  const enter = async (kind, start, more) => { try { const optionsJSON = await ask(`${kind}/begin`, more); await ask(`${kind}/finish`, { response: await start({ optionsJSON }) }); location.reload(); } catch (e) { note(e.name === 'NotAllowedError' ? 'No passkey was used. Try again when you are ready.' : e.message); } };
  $('login').onclick = () => enter('login', startAuthentication, {});
  $('join').onsubmit = e => { e.preventDefault(); enter('join', startRegistration, { invite, name: $('join-name').value }); };
}
arrive().catch(e => note(e.message));
// An invite opened while the page is already up changes only the #, so nothing reloads by itself.
addEventListener('hashchange', () => { if (!myName && location.hash) arrive().catch(e => note(e.message)); });
globalThis.jam = { played, wild: () => [...stage?.running.keys() ?? []], room: () => room, level: () => speakers?.level() ?? 0, bar: () => barAt(room.clock, now()) };
