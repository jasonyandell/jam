// Serves the page, holds the rooms, and tells everyone when one changes. Runs no mod code.
import http from 'node:http';
import { mkdirSync, readFileSync, writeFileSync, renameSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { WebSocketServer } from 'ws';
import { newRoom, reduce } from './src/floor/room.js';
import { starter } from './src/starter.js';
import { door } from './src/door.js';

const here = p => fileURLToPath(new URL(p, import.meta.url));
const PORT = Number(process.env.PORT ?? 4242), FILE = process.env.JAM_DATA ?? here('./data/rooms.json');
// Only this computer, until there is a real lock on the door.
const HOSTS = new Set([`localhost:${PORT}`, `127.0.0.1:${PORT}`]);
const NAME = /^[a-z][a-z0-9-]{0,39}$/, MAX_ROOMS = 50;

const bundle = async (entry, format) => (await build({ entryPoints: [here(entry)], bundle: true, write: false, minify: true, format, define: { global: 'globalThis' }, logLevel: 'error' })).outputFiles[0].text;
const [app, worker, screen] = await Promise.all([bundle('./src/ui/app.js', 'esm'), bundle('./src/mods/worker.js', 'iife'), bundle('./src/screen/inside.js', 'iife')]);
const JS = 'text/javascript; charset=utf-8';
const files = { '/build/app.js': [JS, app], '/build/worker.js': [JS, worker], '/build/screen.js': [JS, screen], '/style.css': ['text/css', readFileSync(here('./src/ui/style.css'))] };
const page = readFileSync(here('./src/ui/index.html'));

const rooms = new Map(existsSync(FILE) ? Object.entries(JSON.parse(readFileSync(FILE, 'utf8'))) : []);
let saving;
const save = () => { saving ??= setTimeout(() => { saving = null; mkdirSync(new URL('.', `file://${FILE}`), { recursive: true }); writeFileSync(`${FILE}.new`, JSON.stringify(Object.fromEntries(rooms))); renameSync(`${FILE}.new`, FILE); }, 500); };
const people = new Map(); // room name -> Set of sockets
const tell = name => { const m = JSON.stringify({ room: rooms.get(name), people: people.get(name)?.size ?? 0 }); for (const ws of people.get(name) ?? []) ws.send(m); };
const roomOf = name => {
  if (!NAME.test(name)) return null;
  if (!rooms.has(name)) {
    if (rooms.size >= MAX_ROOMS) return null;
    const now = Date.now(); let room = newRoom(now - 60000);
    for (const m of starter) room = reduce(room, { do: 'send', by: 'the house', ...m }, now - 30000).room;
    rooms.set(name, room); save();
  }
  return rooms.get(name);
};
const act = (name, cmd) => {
  const now = Date.now(), room = roomOf(name);
  if (!room) return { error: 'no such room' };
  const { room: next, from, error } = reduce(room, cmd ?? {}, now);
  if (error) return { error };
  rooms.set(name, next); save(); tell(name);
  return { ok: true, ...(from === undefined ? {} : { comesInAtBar: from }) };
};
const split = (name, to) => {
  if (!roomOf(name)) return { error: 'no such room' };
  if (typeof to !== 'string' || !NAME.test(to)) return { error: 'to: lower-case letters, digits and dashes' };
  if (rooms.has(to)) return { error: 'that name is taken' };
  if (rooms.size >= MAX_ROOMS) return { error: 'too many rooms' };
  rooms.set(to, rooms.get(name)); save();
  return { ok: true, room: `/r/${to}` };
};

const body = req => new Promise((yes, no) => { let s = ''; req.on('data', d => { s += d; if (s.length > 40000) { no(new Error('too big')); req.destroy(); } }); req.on('end', () => { try { yes(JSON.parse(s)); } catch { no(new Error('that is not JSON')); } }); });
// Another website must not be able to play our room through a visitor's browser.
const ours = req => HOSTS.has(req.headers.host) && (!req.headers.origin || req.headers.origin === `http://${req.headers.host}`);

const server = http.createServer(async (req, res) => {
  const send = (code, type, data) => { res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }); res.end(data); };
  const json = (data, code = data.error ? 400 : 200) => send(code, 'application/json', JSON.stringify(data));
  if (!ours(req)) return json({ error: 'not from here' }, 403);
  const path = new URL(req.url, 'http://x').pathname, [, top, name = 'main', more] = path.split('/');
  if (req.method === 'POST' && top === 'api') {
    if (!req.headers['content-type']?.startsWith('application/json')) return json({ error: 'send content-type: application/json' });
    try { const b = await body(req); return json(more === 'split' ? split(name, b?.to) : more ? { error: 'no such thing' } : act(name, b)); }
    catch (e) { return json({ error: e.message }); }
  }
  if (req.method !== 'GET') return json({ error: 'GET or POST' }, 405);
  if (Object.hasOwn(files, path)) return send(200, ...files[path]);
  if (path === '/') { res.writeHead(302, { location: '/r/main' }); return res.end(); }
  if (!['r', 'api', 'door'].includes(top) || !roomOf(name)) return json({ error: 'nothing here' }, 404);
  if (top === 'r') return send(200, 'text/html; charset=utf-8', page);
  if (top === 'api') return json(roomOf(name));
  return send(200, 'text/plain; charset=utf-8', door(name, roomOf(name), Date.now(), `http://${req.headers.host}`));
});

const wss = new WebSocketServer({ noServer: true, maxPayload: 40000 });
server.on('upgrade', (req, socket, head) => {
  const [, top, name] = req.url.split('/');
  if (!ours(req) || top !== 'live' || !roomOf(name ?? '')) return socket.destroy();
  wss.handleUpgrade(req, socket, head, ws => {
    if (!people.has(name)) people.set(name, new Set());
    people.get(name).add(ws); tell(name);
    ws.on('message', raw => {
      let m; try { m = JSON.parse(raw); } catch { return; }
      if (m?.ping !== undefined) return ws.send(JSON.stringify({ pong: m.ping, now: Date.now() }));
      const r = act(name, m); if (r.error && m?.do !== 'trouble') ws.send(JSON.stringify(r));
    });
    ws.on('error', () => {});
    ws.on('close', () => { people.get(name).delete(ws); tell(name); });
  });
});
server.listen(PORT, '127.0.0.1', () => console.log(`the jam is at http://localhost:${PORT}\nAIs come in at  http://localhost:${PORT}/door/main`));
