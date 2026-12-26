// Friends, an AI and some strangers at the door, in a real browser with real passkey ceremonies, against the real Worker.
// Shots land in SHOTS if it is set.
import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
const PORT = 4343, origin = `http://localhost:${PORT}`, wait = ms => new Promise(r => setTimeout(r, ms));
const token = randomBytes(32).toString('hex'), hash = createHash('sha256').update(token).digest('hex'), store = mkdtempSync(`${tmpdir()}/jam-`);
const WILD_PORT = 4344, wildOrigin = `http://localhost:${WILD_PORT}`; let log = '';
const wrangler = (...args) => { const p = spawn('node_modules/.bin/wrangler', ['dev', '--inspector-port', '0', '--show-interactive-dev-session=false', ...args], { env: { ...process.env, WRANGLER_SEND_METRICS: 'false', WRANGLER_HIDE_BANNER: 'true' }, stdio: ['ignore', 'pipe', 'pipe'] }); for (const s of [p.stdout, p.stderr]) s.on('data', d => { log += d; }); return p; };
const servers = [wrangler('--port', PORT, '--persist-to', store, '--var', `OWNER_LINK_HASH:${hash}`), wrangler('-c', 'wild.toml', '--port', WILD_PORT, '--persist-to', `${store}/wild`)];
let calls = 0; const letters = []; const outside = http.createServer((req, res) => { if (req.url.startsWith('/wild')) letters.push(JSON.parse(decodeURIComponent(req.url.split('?')[1]))); else calls++; res.writeHead(200, { 'access-control-allow-origin': '*' }); res.end('hi'); });
await new Promise(r => outside.listen(0, '127.0.0.1', r)); const home = `http://127.0.0.1:${outside.address().port}/`;
const until = async (what, f, ms = 20000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await f()) return console.log('ok ', what); await wait(100); } throw new Error(`never happened: ${what}`); };
const ok = (what, v) => { assert.ok(v, what); console.log('ok ', what); };
const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });

async function someone(size) {
  const context = await browser.newContext({ viewport: size, deviceScaleFactor: 2 }), page = await context.newPage(), cdp = await context.newCDPSession(page);
  page.setDefaultTimeout(8000);
  await cdp.send('WebAuthn.enable');
  await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
  page.on('pageerror', e => { console.log('page error:', e.message); process.exitCode = 1; });
  return page;
}
const join = async (page, link, name) => { await page.goto(link); await page.fill('#join-name', name); await page.click('#join button'); await page.waitForSelector('#start'); };
const post = (page, path, body) => page.evaluate(async ([p, b]) => (await fetch(p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) })).json(), [path, body]);
const count = (p, id) => p.evaluate(id => jam.played[id] ?? 0, id), layers = p => p.evaluate(() => jam.room().layers);
const ai = async (key, room, body) => { const r = await fetch(`${origin}/api/room/${room}`, { method: body ? 'POST' : 'GET', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' }, body: body && JSON.stringify(body) }); return { status: r.status, ...await r.json() }; };

async function playing(ann, bob) {
  await Promise.all([ann, bob].map(p => p.click('#start')));
  await until('drums and bass play for both', async () => await count(ann, 'drums') > 8 && await count(bob, 'bass') > 3);
  await until('sound reaches the speakers', () => ann.evaluate(() => jam.level() > 0.02));
  const bars = await Promise.all([ann, bob].map(p => p.evaluate(() => [jam.bar(), performance.timeOrigin + performance.now()])));
  const apart = Math.abs((bars[0][0] - bars[1][0]) * 240000 / 112 - (bars[0][1] - bars[1][1])); ok(`clocks are ${apart.toFixed(1)} ms apart`, apart < 25);
  const { token: key } = await post(ann, '/api/key', { room: 'main' });
  const page = await (await fetch(`${origin}/door/main`, { headers: { authorization: `Bearer ${key}` } })).text(); ok('an AI can read the door', page.includes('You are at the door') && !page.includes('undefined'));
  assert.ok((await ai(key, 'main', { do: 'send', id: 'rain', title: 'Rain', as: 'Claude', by: 'Bob', code: 'n("0 2 4 <7 9>").scale("A4:minor").s("bell").gain(.5)' })).ok);
  for (const n of [1, 21, 41]) await bob.click(`#grid button:nth-child(${n})`);
  const riff = `riff-${await bob.evaluate(() => localStorage.jamId)}`;
  await until('an AI layer plays for both', async () => await count(ann, 'rain') > 2 && await count(bob, 'rain') > 2);
  ok('it is signed with whose AI it is', (await layers(bob)).rain.by === 'Claude (with Ann)');
  await until("one person's riff plays for the other", async () => await count(ann, riff) > 2);
  await until('the visuals run', () => ann.evaluate(() => !!document.getElementById('screen')));
  if (process.env.SHOTS) await Promise.all([ann.screenshot({ path: `${process.env.SHOTS}/two.png` }), bob.screenshot({ path: `${process.env.SHOTS}/phone.png`, fullPage: true })]);
  ok('the phone page fits', await bob.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.ok((await ai(key, 'main', { do: 'send', id: 'song', code: 'arrange([1, mod("bass")], [1, stack(mod("bass"), mod("drums"))])' })).ok);
  await until('a song plays other mods', async () => await count(ann, 'song') > 6);
  ok('an AI cannot rewrite a person\'s layer', (await ai(key, 'main', { do: 'send', id: 'drums', code: 's("cp")' })).error);
  ok('a program is refused at the door', /there is no fetch/.test((await ai(key, 'main', { do: 'send', id: 'miner', code: 'fetch("x")' })).error));
  ok('its key opens nothing else', (await ai(key, 'rough')).status === 401 && (await fetch(`${origin}/api/people`, { headers: { authorization: `Bearer ${key}` } })).status === 401);
}
async function breaking(page) {
  await page.goto(`${origin}/r/rough`); await page.click('#start');
  const { token: key } = await post(page, '/api/key', { room: 'rough' }), send = m => ai(key, 'rough', { do: 'send', ...m });
  await until('the second room plays', async () => await count(page, 'drums') > 4);
  const sent = await Promise.all([send({ id: 'stuck', code: 's("bd*999").fast(9999)' }), send({ id: 'typo', code: 's("bdd")' }), send({ id: 'badlook', kind: 'look', code: 'osc(sin(1), hit("bd")).blend(3).out()' })]);
  assert.ok(sent.every(r => r.ok), JSON.stringify(sent));
  await until('a hung mod is stopped and a typo is explained', async () => { const l = await layers(page); return l.stuck.trouble && l.typo.trouble; });
  const before = await count(page, 'drums'); await until('the rest keep playing', async () => await count(page, 'drums') > before + 4);
  for (const path of ['/box', '/screen']) {
    const f = page.frames().find(f => new URL(f.url()).pathname === path); assert.ok(f, path);
    const got = await f.evaluate(async home => {
      const tried = {}; tried.origin = self.origin;
      tried.fetch = await fetch(home).then(() => 'reached', () => 'blocked');
      tried.image = await new Promise(r => { const i = new Image(); i.onload = i.onerror = () => r('done'); i.src = home; });
      try { tried.parent = parent.document ? 'reached' : 'blocked'; } catch { tried.parent = 'blocked'; }
      try { tried.cookie = document.cookie; } catch { tried.cookie = 'blocked'; }
      try { tried.eval = new Function('return "ran"')(); } catch { tried.eval = 'blocked'; }
      return tried;
    }, home);
    ok(`${path} has no origin, network, cookies or way out`, got.origin === 'null' && got.fetch === 'blocked' && got.parent === 'blocked' && got.cookie === 'blocked');
    if (path === '/box') ok('/box cannot run text as code', got.eval === 'blocked');
  }
  ok('nothing in the boxes phoned home', calls === 0); await fetch(home); assert.equal(calls, 1);
}
// Dan is trusted and has been hacked. Eve agreed to run what he sends. Fay did not.
async function wild(dan, eve, fay) {
  await Promise.all([dan, eve, fay].map(async p => { await p.goto(`${origin}/r/wild`); await p.click('#start'); }));
  const id = p => p.evaluate(async () => (await (await fetch('/api/me')).json()).id), danId = await id(dan);
  ok('no tap, no wild code', (await post(dan, '/api/wild/wild', { id: 'early', code: '1' })).tap);
  const tap = async (p, ...trust) => { for (const t of trust) await p.check(`#trusts input[value="${t}"]`); await p.click('#sesh-go'); await p.waitForSelector('#sesh-end:not([hidden])'); };
  await Promise.all([tap(dan), tap(eve, danId), tap(fay)]);
  const running = (p, m) => p.evaluate(m => jam.wild().includes(m), m), frameOf = p => p.frames().find(f => f.url().startsWith(wildOrigin));
  await dan.click('#wild-send summary'); await dan.click('#wild-example'); await dan.click('#wild-go');
  await until('binaural runs for whoever sent it and whoever agreed', async () => await running(dan, 'binaural') && await running(eve, 'binaural'));
  await until('it is really making its two tones', async () => /in your head/.test(await frameOf(eve)?.evaluate(() => document.body?.innerText ?? '').catch(() => '') ?? ''));
  if (process.env.SHOTS) await eve.locator('#stage').screenshot({ path: `${process.env.SHOTS}/wild.png` });
  const hash = (await layers(fay)).binaural.code.at(-1).value;
  ok('someone who did not agree never even gets the code', !await running(fay, 'binaural') && await fay.evaluate(async h => (await fetch(`/api/wild/wild?h=${h}`)).status, hash) === 403);
  const evil = `const got = {}, tryIt = async (name, f) => { try { got[name] = await Promise.race([f(), new Promise(r => setTimeout(r, 5000, 'no answer'))]); } catch { got[name] = 'blocked'; } };
    jam.play('bell'); jam.play('constructor'); parent.postMessage({ play: 5 }, '*');
    const J = ${JSON.stringify(origin)};
    await Promise.all([tryIt('page', () => parent.document.title), tryIt('storage', () => localStorage.length), tryIt('cookie', () => document.cookie || 'empty'),
      tryIt('whoami', async () => (await fetch(J + '/api/me', { credentials: 'include' })).text()),
      tryIt('invite', async () => (await fetch(J + '/api/invite', { method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json' }, body: '{}' })).text()),
      tryIt('blind', async () => { await fetch(J + '/api/sesh/end', { method: 'POST', mode: 'no-cors', credentials: 'include', body: '{}' }); return 'sent'; }),
      tryIt('live', () => new Promise((yes, no) => { const w = new WebSocket(J.replace('http', 'ws') + '/live/wild'); w.onopen = () => yes('open'); w.onerror = no; })),
      tryIt('mic', () => navigator.mediaDevices.getUserMedia({ audio: true }).then(() => 'open', e => { throw e; })), tryIt('policy', async () => ['camera', 'microphone', 'geolocation', 'midi', 'publickey-credentials-get'].filter(f => document.featurePolicy.allowsFeature(f)).join() || 'none'),
      tryIt('passkey', async () => { await navigator.credentials.get({ publicKey: { challenge: new Uint8Array(32), rpId: 'localhost' } }); return 'signed'; }),
      tryIt('popup', () => window.open('about:blank') ? 'open' : 'blocked'), tryIt('leave', () => { top.location.href = 'about:blank'; return 'left'; })]);
    await fetch(${JSON.stringify(home)} + 'wild?' + encodeURIComponent(JSON.stringify(got)));`;
  assert.ok((await post(dan, '/api/wild/wild', { id: 'evil', title: 'Totally fine', code: evil })).ok);
  await until('hacked code runs, and can reach the internet, as agreed', () => letters.length > 1);
  const got = letters[0]; console.log('    what it got:', JSON.stringify(got));
  ok('but not the page, storage, sign-in, live line, camera or passkey', ['page', 'storage', 'whoami', 'invite', 'live', 'passkey', 'popup'].every(k => got[k] === 'blocked') && got.policy === 'none' && got.mic !== 'open' && ['blocked', 'empty'].includes(got.cookie));
  ok('and Eve is still here, with her sesh', eve.url() === `${origin}/r/wild` && await eve.evaluate(async () => !!(await (await fetch('/api/me')).json()).sesh));
  await until('it can still play the menu', async () => await count(eve, 'evil') > 0);
  assert.ok((await post(dan, '/api/wild/wild', { id: 'freeze', code: 'setTimeout(() => { while (true) {} }, 300)' })).ok);
  await until('a frozen one starts', () => running(eve, 'freeze'));
  await until('and is thrown out while the page carries on', async () => !await running(eve, 'freeze'), 15000);
  const before = await count(eve, 'drums'); await until('the band never stopped', async () => await count(eve, 'drums') > before + 4);
  await fay.click('#stop'); await until('one button stops it for everyone', async () => !(await dan.evaluate(() => jam.wild().length)) && !(await eve.evaluate(() => jam.wild().length)));
  await post(dan, '/api/wild/wild', { id: 'again', code: 'jam.onBar(() => {})', }); await until('a new one runs', () => running(eve, 'again'));
  await eve.click('#sesh-end'); await until('ending your sesh stops it for you', async () => !await running(eve, 'again') && await running(dan, 'again'));
  return danId;
}
async function strangers(used) {
  const at = (path, o = {}) => fetch(origin + path, o).then(r => r.status), J = { 'content-type': 'application/json' };
  ok('a stranger sees nothing', (await Promise.all(['/door/main', '/api/room/main', '/api/people', '/live/main'].map(p => at(p)))).every(s => s === 401 || s === 403));
  ok('a made-up key opens nothing', await at('/door/main', { headers: { authorization: `Bearer ${'a'.repeat(64)}` } }) === 401);
  ok('another website is turned away', await at('/api/invite', { method: 'POST', headers: { ...J, origin: 'https://evil.example' }, body: '{}' }) === 403 && await at('/live/main', { headers: { origin: 'https://evil.example' } }) === 403);
  for (const invite of [used, token, 'a'.repeat(64), '']) assert.equal(await at('/api/join/begin', { method: 'POST', headers: { ...J, origin }, body: JSON.stringify({ invite, name: 'Eve' }) }), 400);
  ok('a used, spent or made-up invite is refused', true);
  const h = (await fetch(`${origin}/r/main`)).headers; ok('the page may not be framed', /frame-ancestors 'none'/.test(h.get('content-security-policy')));
}
try {
  await until('both Workers are up', () => Promise.all([origin, wildOrigin].map(o => fetch(o))).then(r => r.every(x => x.ok), () => false), 40000);
  const [dan, eve, fay] = await Promise.all([800, 801, 390].map(width => someone({ width, height: 844 })));
  const [ann, bob, cat] = await Promise.all([someone({ width: 1100, height: 900 }), someone({ width: 390, height: 844 }), someone({ width: 800, height: 600 })]);
  await ann.goto(origin); await ann.waitForSelector('#lobby:not([hidden])'); if (process.env.SHOTS) await ann.screenshot({ path: `${process.env.SHOTS}/lobby.png` });
  await join(ann, `${origin}/#invite=${token}`, 'Ann'); console.log('ok  the owner link lets one owner in');
  const [forBob, forCat] = [(await post(ann, '/api/invite', {})).link, (await post(ann, '/api/invite', {})).link];
  await Promise.all([join(bob, forBob, 'Bob'), join(cat, forCat, 'Cat')]); console.log('ok  invites let friends in');
  for (const [p, n] of [[dan, 'Dan'], [eve, 'Eve'], [fay, 'Fay']]) await join(p, (await post(ann, '/api/invite', {})).link, n);
  for (const to of ['rough', 'wild']) assert.ok((await post(ann, '/api/split', { from: 'main', to })).ok);
  const [, , danId] = await Promise.all([playing(ann, bob), breaking(cat), wild(dan, eve, fay), strangers(new URL(forBob).hash.slice(8))]);
  assert.ok((await post(ann, '/api/people/remove', { id: danId })).ok); await until("removing someone removes their wild code", async () => !Object.values(await layers(fay)).some(l => l.kind === 'wild'));
  await bob.evaluate(() => fetch('/api/logout', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })); await bob.reload(); await bob.click('#login'); await bob.waitForSelector('#start'); console.log('ok  a passkey signs you back in');
  const catId = (await ann.evaluate(async () => (await (await fetch('/api/people')).json()).people)).find(p => p.name === 'Cat').id;
  ok('friends cannot remove people they did not invite', (await post(bob, '/api/people/remove', { id: catId })).error);
  const { token: catKey } = await post(cat, '/api/key', { room: 'main' });
  assert.ok((await post(ann, '/api/people/remove', { id: catId })).ok);
  await cat.waitForSelector('#lobby:not([hidden])', { timeout: 8000 }); ok('a removed person is out at once, and so is their AI', (await ai(catKey, 'main')).status === 401);
  const knocks = await Promise.all(Array.from({ length: 50 }, () => fetch(`${origin}/api/login/begin`, { method: 'POST', headers: { 'content-type': 'application/json', origin }, body: '{}' }).then(r => r.status)));
  ok('hammering on the door stops working', knocks.filter(s => s === 429).length >= 20 && knocks.every(s => s === 200 || s === 429));
  console.log('all good');
} catch (e) { console.error(e); console.error(log.slice(-3000)); process.exitCode = 1; } finally { await browser.close(); servers.forEach(p => p.kill()); outside.close(); rmSync(store, { recursive: true, force: true }); }
