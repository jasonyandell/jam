// The door. Everything that is not a plain page file comes through here, and nothing gets further without being let in.
import { NAME, SECRET, SESSION, CEREMONY, cookie, cookieOf, json, readJson, text } from './lib.js';
import { door } from '../src/door.js';
export { Ring } from './ring.js';
export { Room } from './room.js';

const CLOSED = { error: 'You are not signed in.' };
export default {
  async fetch(req, env) {
    try { return await answer(req, env); }
    catch (e) { console.error(e); return json({ error: 'Something broke on our side.' }, 500); }
  },
};

async function answer(req, env) {
  const url = new URL(req.url), [, top, a = '', b = '', more] = url.pathname.split('/');
  const ring = env.RING.get(env.RING.idFromName('ring')), roomNamed = n => env.ROOM.get(env.ROOM.idFromName(n));
  const get = req.method === 'GET', post = req.method === 'POST';
  if ((!get && !post) || more !== undefined || !['api', 'door', 'live'].includes(top)) return json({ error: 'nothing here' }, 404);
  const bearer = /^Bearer ([0-9a-f]{64})$/.exec(req.headers.get('authorization') ?? '')?.[1], session = cookieOf(req, SESSION);

  // An AI: a bearer key, one room, and only the door, the room and commands.
  if (req.headers.has('authorization')) {
    const name = top === 'api' && a === 'room' ? b : top === 'door' && !b ? a : '';
    if (!(await env.KNOCKS.limit({ key: `ai ${ip(req)}` })).success) return json({ error: 'Too many knocks. Wait a minute.' }, 429);
    const who = bearer && NAME.test(name) ? await ring.who('key', bearer) : null;
    if (!who || who.room !== name) return json({ error: 'That key does not open this. Ask your person for a new one.' }, 401);
    const room = roomNamed(name);
    if (top === 'door' && get) return text(door(name, await room.state(), Date.now(), url.origin));
    if (top === 'api' && get) return json(publicRoom(await room.state()));
    if (top === 'api') return withBody(req, m => { const as = typeof m.as === 'string' ? m.as.replace(/[^\w .-]/g, '').trim().slice(0, 20) : ''; return room.act(m, { id: who.id, name: `${as || 'an AI'} (with ${who.name})`, ai: true }); });
    return json({ error: 'nothing here' }, 404);
  }

  // A person. Another website cannot act as them: every change and every live line must come from our own page.
  if ((post || top === 'live') && req.headers.get('origin') !== url.origin) return json({ error: 'not from here' }, 403);
  if (top === 'api' && post && (a === 'join' || a === 'login') && (b === 'begin' || b === 'finish')) {
    // Cloudflare's own limit is loose: in a live test it let 120 through in half a minute. The ring keeps the real count.
    if (!(await env.KNOCKS.limit({ key: ip(req) })).success || await ring.tooMany(ip(req))) return json({ error: 'Too many tries. Wait a minute.' }, 429);
    return withBody(req, async m => {
      if (b === 'begin') { const r = await ring.begin(a, { invite: m.invite, name: m.name }, url.hostname); return r.error ? r : json(r.options, 200, [cookie(CEREMONY, r.token, 300)]); }
      const token = cookieOf(req, CEREMONY); if (!token) return { error: 'Please try again.' };
      const r = await ring.finish(a, token, m.response, url.hostname, url.origin);
      return r.error ? r : json({ ok: true }, 200, [cookie(SESSION, r.session, r.seconds), cookie(CEREMONY, '', 0)]);
    });
  }
  const me = session ? await ring.who('session', session) : null;
  if (top === 'api' && a === 'me' && get) return json(me ? { name: me.name, rooms: await ring.rooms() } : { name: null });
  if (!me) return json(CLOSED, 401);

  if (top === 'live' && get && NAME.test(a) && !b) {
    if (req.headers.get('upgrade') !== 'websocket') return json({ error: 'nothing here' }, 404);
    if (!await ring.hasRoom(a)) return json({ error: 'no such room' }, 404);
    // A live line lasts at most a day, then the page signs in again by itself with its cookie.
    const who = encodeURIComponent(JSON.stringify({ id: me.id, name: me.name, until: Date.now() + 86400000 }));
    return roomNamed(a).fetch('https://room/', { headers: { upgrade: 'websocket', 'x-jam-who': who } });
  }
  if (top !== 'api') return json({ error: 'nothing here' }, 404);
  if (a === 'people' && get && !b) return json({ people: await ring.people(me) });
  if (!post) return json({ error: 'nothing here' }, 404);
  switch (`${a}/${b}`) {
    case 'logout/': await ring.leave(session); return json({ ok: true }, 200, [cookie(SESSION, '', 0)]);
    case 'invite/': { const r = await ring.makeInvite(me.id); return json(r.error ? r : { link: `${url.origin}/#invite=${r.token}` }); }
    case 'key/': return withBody(req, m => typeof m.room === 'string' && NAME.test(m.room) ? ring.makeKey(me.id, m.room) : { error: 'no such room' });
    case 'people/remove': return withBody(req, async m => {
      const r = await ring.remove(me, m.id); if (r.error) return r;
      await Promise.all(r.rooms.map(n => roomNamed(n).kick(String(m.id)))); return { ok: true };
    });
    case 'split/': return withBody(req, async m => {
      if (typeof m.from !== 'string' || !NAME.test(m.from) || !await ring.hasRoom(m.from)) return { error: 'no such room' };
      const r = await ring.addRoom(m.to, me.id); if (r.error) return r;
      await roomNamed(m.to).copyFrom(await roomNamed(m.from).state()); return { ok: true, room: `/r/${m.to}` };
    });
  }
  return json({ error: 'nothing here' }, 404);
}
const ip = req => req.headers.get('cf-connecting-ip') ?? 'local';
const publicRoom = room => ({ ...room, layers: Object.fromEntries(Object.entries(room.layers).map(([k, { owner, ...l }]) => [k, l])) });
async function withBody(req, f) {
  let m; try { m = await readJson(req); } catch (e) { return json({ error: e.message }); }
  const r = await f(m); return r instanceof Response ? r : json(r);
}
