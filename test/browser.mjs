// Two people and an AI in one room, in a real browser. Shots land in SHOTS if it is set.
import { spawn } from 'node:child_process';
import http from 'node:http';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? 'playwright');
const PORT = 4343, origin = `http://localhost:${PORT}`, wait = ms => new Promise(r => setTimeout(r, ms));
const server = spawn(process.execPath, ['server.mjs'], { env: { ...process.env, PORT, JAM_DATA: `${mkdtempSync(`${tmpdir()}/jam-`)}/rooms.json` }, stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise(r => server.stdout.once('data', r));
const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const api = async (body, path = 'main') => (await fetch(`${origin}/api/${path}`, body && { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })).json();
const until = async (what, f, ms = 15000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await f()) return console.log('ok ', what); await wait(100); } throw new Error(`never happened: ${what}`); };
// Somewhere a mod might try to phone home. It says yes to everyone, so only the box can stop a mod reaching it.
let calls = 0; const outside = http.createServer((_, res) => { calls++; res.writeHead(200, { 'access-control-allow-origin': '*' }); res.end('hi'); });
await new Promise(r => outside.listen(0, '127.0.0.1', r)); const home = `http://127.0.0.1:${outside.address().port}/`;
const come = async (room, size) => { const p = await browser.newPage({ viewport: size, deviceScaleFactor: 2 }); p.on('pageerror', e => { console.log('page error:', e.message); process.exitCode = 1; }); await p.goto(`${origin}/r/${room}`); await p.click('#start'); return p; };
const count = (p, id) => p.evaluate(id => jam.played[id] ?? 0, id);

async function playing() {
  const [a, b] = await Promise.all([come('main', { width: 1100, height: 900 }), come('main', { width: 390, height: 844 })]);
  await until('drums and bass play for both', async () => await count(a, 'drums') > 8 && await count(b, 'bass') > 3);
  await until('sound reaches the speakers', () => a.evaluate(() => jam.level() > 0.02));
  const bars = await Promise.all([a, b].map(p => p.evaluate(() => [jam.bar(), performance.timeOrigin + performance.now()])));
  const apart = Math.abs((bars[0][0] - bars[1][0]) * 240000 / 112 - (bars[0][1] - bars[1][1])); console.log('    clocks apart, ms:', apart.toFixed(1)); assert.ok(apart < 25);
  assert.match(await (await fetch(`${origin}/door/main`)).text(), /You are at the door/);
  assert.ok((await api({ do: 'send', id: 'rain', title: 'Rain', by: 'an AI', code: 'n("0 2 4 <7 9>").scale("A4:minor").s("bell").gain(.5)' })).ok);
  for (const n of [1, 21, 41]) await b.click(`#grid button:nth-child(${n})`);
  const riff = `riff-${await b.evaluate(() => localStorage.jamId)}`;
  await until('an AI layer plays for both', async () => await count(a, 'rain') > 2 && await count(b, 'rain') > 2);
  await until("one person's riff plays for the other", async () => await count(a, riff) > 2);
  if (process.env.SHOTS) await Promise.all([a.screenshot({ path: `${process.env.SHOTS}/two.png` }), b.screenshot({ path: `${process.env.SHOTS}/phone.png` })]);
  const wide = await b.evaluate(() => document.documentElement.scrollWidth - innerWidth); assert.ok(wide <= 0, `phone page is ${wide}px too wide`);
  await api({ do: 'send', id: 'song', title: 'The song', by: 'an AI', code: 'arrange([1, mod("bass")], [1, stack(mod("bass"), mod("drums"))])' });
  await until('a song plays other mods', async () => await count(a, 'song') > 6);
}
async function breaking() {
  const a = await come('rough', { width: 800, height: 600 }), say = m => api(m, 'rough'), layers = async () => (await api(null, 'rough')).layers;
  await until('the second room plays', async () => await count(a, 'drums') > 4);
  await say({ do: 'send', id: 'stuck', code: 'while (true) {}' }); await say({ do: 'send', id: 'typo', code: 's("bdd")' });
  await say({ do: 'send', id: 'nosy', code: `fetch("${home}").catch(() => {}), s("bd")` });
  await say({ do: 'send', id: 'nosylook', kind: 'look', code: `fetch("${home}").catch(() => {}); osc().out()` });
  await until('a hung mod is stopped and a typo is explained', async () => { const l = await layers(); return l.stuck.trouble && l.typo.trouble; });
  await until('the mod that phoned home did run', async () => await count(a, 'nosy') > 0);
  const before = await count(a, 'drums'); await until('the rest keep playing', async () => await count(a, 'drums') > before + 4);
  await say({ do: 'send', id: 'badlook', kind: 'look', code: 'nope().out()' });
  await until('a broken look is explained', async () => (await layers()).badlook.trouble);
  assert.equal(calls, 0); await fetch(home); assert.equal(calls, 1); console.log('ok  mods cannot reach the network');
}
async function doors() {
  assert.ok((await api({ to: 'strange' }, 'plain/split')).ok); await api({ do: 'drop', id: 'bass' }, 'strange');
  assert.ok((await api(null, 'plain')).layers.bass && !(await api(null, 'strange')).layers.bass); console.log('ok  a split goes its own way');
  assert.equal((await fetch(`${origin}/api/main`, { method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://evil.example' }, body: '{}' })).status, 403); console.log('ok  other websites are turned away');
}
try {
  await Promise.all([playing(), breaking(), doors()]);
  console.log('all good');
} catch (e) { console.error(e); process.exitCode = 1; } finally { await browser.close(); server.kill(); outside.close(); }
