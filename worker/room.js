// One jam. Holds the room, applies commands in order, and tells everyone. It only ever sees people the door let in.
import { DurableObject } from 'cloudflare:workers';
import { newRoom, reduce } from '../src/floor/room.js';
import { starter } from '../src/starter.js';
import { Bucket, hash } from './lib.js';
const HOUSE = { id: 'house', name: 'the house' }, MAX_SOCKETS = 40, MAX_EACH = 5;

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env); this.buckets = new Map();
    ctx.blockConcurrencyWhile(async () => { this.room = await ctx.storage.get('room'); });
  }
  state() {
    if (!this.room) { const now = Date.now(); this.room = newRoom(now - 60000); for (const m of starter) this.room = reduce(this.room, { do: 'send', ...m }, now - 30000, HOUSE).room; this.ctx.storage.put('room', this.room); }
    return this.room;
  }
  async copyTo() { this.state(); return { room: this.room, wild: [...await this.ctx.storage.list({ prefix: 'wild:' })] }; }
  async copyFrom({ room, wild }) { if (this.room) return; this.room = room; await this.ctx.storage.put('room', room); for (const [k, v] of wild) await this.ctx.storage.put(k, v); }

  // Wild code. The Worker has already checked a fresh passkey tap before sending, and the reader's consent before reading.
  async sendWild(cmd, who, code) {
    this.state(); const h = await hash(code); await this.ctx.storage.put(`wild:${h}`, code);
    const r = this.act({ ...cmd, do: 'send', kind: 'wild', code: h }, { ...who, wild: true });
    await this.sweep(); return r;
  }
  /** Whose code this is in this room, and the code. */
  async readWild(h) {
    const layer = Object.values(this.state().layers).find(l => l.kind === 'wild' && l.code.some(c => c.value === h));
    return layer ? { owner: layer.owner, code: await this.ctx.storage.get(`wild:${h}`) } : null;
  }
  async sweep() {
    const used = new Set(Object.values(this.room.layers).filter(l => l.kind === 'wild').flatMap(l => l.code.map(c => `wild:${c.value}`)));
    for (const k of (await this.ctx.storage.list({ prefix: 'wild:' })).keys()) if (!used.has(k)) await this.ctx.storage.delete(k);
  }
  /** People are quick with knobs; code is slower. Both have a ceiling. */
  slow(who, code) {
    if (this.buckets.size > 200) this.buckets.clear();
    const id = `${who.id} ${!!who.ai} ${code}`; let b = this.buckets.get(id);
    if (!b) this.buckets.set(id, b = code ? new Bucket(20, 0.7) : new Bucket(60, 20));
    return !b.take();
  }
  act(cmd, who) {
    if (this.slow(who, cmd.do === 'send')) return { error: 'Easy! Give it a few seconds.' };
    const { room, from, error } = reduce(this.state(), cmd, Date.now(), who);
    if (error) return { error };
    this.room = room; this.ctx.storage.put('room', room); this.tell();
    return { ok: true, ...(from === undefined ? {} : { comesInAtBar: from }) };
  }
  tell(gone) {
    const all = this.ctx.getWebSockets().filter(ws => ws !== gone && ws.readyState === 1);
    const m = JSON.stringify({ room: this.state(), people: new Set(all.map(ws => ws.deserializeAttachment().id)).size });
    for (const ws of all) try { ws.send(m); } catch { /* it is closing */ }
  }
  /** Someone is out of the ring: hang up on them, and take their wild code away from everyone. */
  async kick(id) {
    for (const ws of this.ctx.getWebSockets(id)) ws.close(4001, 'signed out');
    const theirs = Object.values(this.state().layers).filter(l => l.kind === 'wild' && l.owner === id); if (!theirs.length) return;
    for (const l of theirs) this.room = reduce(this.room, { do: 'drop', id: l.id }, Date.now(), HOUSE).room;
    await this.ctx.storage.put('room', this.room); this.tell(); await this.sweep();
  }
  // Only the Worker can call this, and only after it has checked the person at the door.
  fetch(req) {
    const who = JSON.parse(decodeURIComponent(req.headers.get('x-jam-who')));
    if (this.ctx.getWebSockets().length >= MAX_SOCKETS || this.ctx.getWebSockets(who.id).length >= MAX_EACH) return new Response('full', { status: 429 });
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server, [who.id]); server.serializeAttachment(who); this.tell();
    return new Response(null, { status: 101, webSocket: client });
  }
  webSocketMessage(ws, raw) {
    const who = ws.deserializeAttachment();
    if (Date.now() > who.until) return ws.close(4001, 'signed out');
    if (typeof raw !== 'string' || raw.length > 12000) return ws.close(1009, 'too big');
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (!m || typeof m !== 'object') return;
    if (typeof m.ping === 'number') { if (!this.slow(who, false)) ws.send(JSON.stringify({ pong: m.ping, now: Date.now() })); return; }
    const r = this.act(m, who); if (r.error && m.do !== 'trouble') ws.send(JSON.stringify(r));
  }
  webSocketClose(ws) { this.tell(ws); }
  webSocketError(ws) { this.tell(ws); }
}
