// The ring: who is in, who vouched for them, their passkeys, and their AIs' keys. One of these for the whole site.
// Every secret is stored only as its hash, works once or runs out, and there is no other way in.
import { DurableObject } from 'cloudflare:workers';
import { generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse } from '@simplewebauthn/server';
import { Bucket, SECRET, NAME, hash, randomHex } from './lib.js';

const MIN = 60000, HOUR = 60 * MIN, DAY = 24 * HOUR;
const LIFE = { ceremony: 5 * MIN, invite: 3 * DAY, session: 30 * DAY, key: 12 * HOUR, sesh: 12 * HOUR, send: 30 * MIN };
const MOST = { members: 50, invites: 5, keys: 3, rooms: 20, ceremonies: 1000, sessions: 8 };
const encode = bytes => btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
const decode = s => Uint8Array.from(atob(s.replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0));
const ALGORITHMS = [-7, -257];
const STALE = { error: 'That invite has been used or has run out. Ask whoever sent it for a new one.' };

export class Ring extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env); this.knocks = new Map();
    this.sql = ctx.storage.sql;
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS members(id TEXT PRIMARY KEY, name TEXT NOT NULL, owner INTEGER NOT NULL, invited_by TEXT, joined INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS passkeys(id TEXT PRIMARY KEY, member TEXT NOT NULL, public_key TEXT NOT NULL, counter INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS secrets(hash TEXT PRIMARY KEY, kind TEXT NOT NULL, member TEXT NOT NULL, room TEXT, expires INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS ceremonies(hash TEXT PRIMARY KEY, kind TEXT NOT NULL, challenge TEXT NOT NULL, member TEXT, name TEXT, invite TEXT, expires INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS seshes(hash TEXT PRIMARY KEY, at INTEGER NOT NULL, trusts TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS owner_links(hash TEXT PRIMARY KEY);
      CREATE TABLE IF NOT EXISTS rooms(name TEXT PRIMARY KEY, made_by TEXT, made INTEGER NOT NULL);
      INSERT OR IGNORE INTO rooms VALUES('main', NULL, 0);`);
  }
  one(q, ...v) { return this.sql.exec(q, ...v).toArray()[0] ?? null; }
  count(q, ...v) { return this.one(`SELECT COUNT(*) n FROM ${q}`, ...v).n; }
  tidy() { for (const t of ['secrets', 'ceremonies']) this.sql.exec(`DELETE FROM ${t} WHERE expires<?`, Date.now()); this.sql.exec('DELETE FROM seshes WHERE hash NOT IN (SELECT hash FROM secrets) OR at<?', Date.now() - LIFE.sesh); }
  async mint(kind, member, room = null) {
    const token = randomHex(32);
    this.sql.exec('INSERT INTO secrets VALUES(?,?,?,?,?)', await hash(token), kind, member, room, Date.now() + LIFE[kind]);
    return token;
  }

  /** The invite behind a hash: a friend's, or the owner link whose hash is in this repo and that works once. */
  invite(h) {
    if (h === this.env.OWNER_LINK_HASH && !this.one('SELECT 1 x FROM owner_links WHERE hash=?', h)) return { owner: 1, by: null };
    const s = this.one("SELECT s.member by_id, m.name by_name FROM secrets s JOIN members m ON m.id=s.member WHERE s.hash=? AND s.kind='invite' AND s.expires>?", h, Date.now());
    return s && { owner: 0, by: s.by_id, name: s.by_name };
  }

  /** Thirty tries at once from one address, then one every two seconds. There is one ring, so this count is exact. */
  tooMany(ip) {
    const from = ip.includes(':') ? ip.split(':').slice(0, 4).join(':') : ip; // one home has many IPv6 addresses
    let b = this.knocks.get(from);
    if (!b) { if (this.knocks.size >= 5000) this.knocks.delete(this.knocks.keys().next().value); this.knocks.set(from, b = new Bucket(30, 0.5)); }
    return !b.take();
  }

  async begin(kind, { invite, name }, rpID) {
    this.tidy();
    let options, member = null, called = null, h = null;
    if (kind === 'join') {
      called = typeof name === 'string' ? name.replace(/[^\p{L}\p{N} .'-]/gu, '').trim().slice(0, 24) : '';
      if (!called) return { error: 'What should we call you?' };
      h = typeof invite === 'string' && SECRET.test(invite) ? await hash(invite) : '';
      if (!this.invite(h)) return STALE;
      member = randomHex(16);
      options = await generateRegistrationOptions({ rpName: 'jam', rpID, userID: new TextEncoder().encode(member), userName: called, userDisplayName: called,
        attestationType: 'none', authenticatorSelection: { residentKey: 'required', userVerification: 'required' }, supportedAlgorithmIDs: ALGORITHMS });
    } else options = await generateAuthenticationOptions({ rpID, userVerification: 'required' });
    // A crowd at the door pushes out the oldest unfinished sign-in of its own kind. It never shuts the door, and people
    // without an invite can only crowd the sign-in line, not the joining one.
    this.sql.exec('DELETE FROM ceremonies WHERE kind=? AND hash NOT IN (SELECT hash FROM ceremonies WHERE kind=? ORDER BY expires DESC LIMIT ?)', kind, kind, MOST.ceremonies - 1);
    const token = randomHex(32);
    this.sql.exec('INSERT INTO ceremonies VALUES(?,?,?,?,?,?,?)', await hash(token), kind, options.challenge, member, called, h, Date.now() + LIFE.ceremony);
    return { options, token };
  }

  /** `sesh` is only for a tap: { session, trusts }, the sign-in it opens and whose wild code it agrees to run. */
  async finish(kind, token, response, rpID, origin, sesh) {
    const c = this.one('DELETE FROM ceremonies WHERE hash=? AND kind=? AND expires>? RETURNING *', await hash(token), kind, Date.now());
    if (!c) return { error: 'That took too long. Please try again.' };
    const expected = { response, expectedChallenge: c.challenge, expectedOrigin: origin, expectedRPID: rpID, requireUserVerification: true };
    let member;
    try {
      if (kind === 'join') {
        const r = await verifyRegistrationResponse({ ...expected, supportedAlgorithmIDs: ALGORITHMS });
        if (!r.verified) throw new Error('not verified');
        const key = r.registrationInfo.credential;
        // Nothing below waits for anything, so two people cannot both spend one invite.
        const refused = this.ctx.storage.transactionSync(() => {
          const invite = this.invite(c.invite); if (!invite) return STALE;
          if (!invite.owner && this.count('members') >= MOST.members) return { error: 'The ring is full.' };
          if (invite.owner) this.sql.exec('INSERT INTO owner_links VALUES(?)', c.invite); else this.sql.exec('DELETE FROM secrets WHERE hash=?', c.invite);
          this.sql.exec('INSERT INTO members VALUES(?,?,?,?,?)', c.member, c.name, invite.owner, invite.by, Date.now());
          this.sql.exec('INSERT INTO passkeys VALUES(?,?,?,?)', key.id, c.member, encode(key.publicKey), key.counter);
        });
        if (refused) return refused;
        member = c.member;
      } else {
        const key = this.one('SELECT * FROM passkeys WHERE id=?', String(response?.id ?? ''));
        if (!key || response.response?.userHandle !== encode(new TextEncoder().encode(key.member))) throw new Error('unknown passkey');
        const r = await verifyAuthenticationResponse({ ...expected, credential: { id: key.id, publicKey: decode(key.public_key), counter: key.counter } });
        if (!r.verified || !this.one('UPDATE passkeys SET counter=? WHERE id=? RETURNING id', r.authenticationInfo.newCounter, key.id)) throw new Error('not verified');
        member = key.member;
        if (kind === 'tap') {
          const h = await hash(sesh.session), s = this.one("SELECT member FROM secrets WHERE hash=? AND kind='session' AND expires>?", h, Date.now());
          if (s?.member !== member) return { error: 'That passkey belongs to someone else.' };
          const trusts = [...new Set(Array.isArray(sesh.trusts) ? sesh.trusts : [])].filter(id => typeof id === 'string' && id !== member && this.one('SELECT 1 x FROM members WHERE id=?', id));
          this.sql.exec('INSERT OR REPLACE INTO seshes VALUES(?,?,?)', h, Date.now(), JSON.stringify(trusts));
          return { ok: true };
        }
      }
    } catch { return { error: 'That passkey did not work here.' }; }
    const session = await this.mint('session', member);
    if (!this.one('SELECT 1 x FROM members WHERE id=?', member)) { this.sql.exec('DELETE FROM secrets WHERE member=?', member); return { error: 'You are no longer in the ring.' }; }
    this.sql.exec("DELETE FROM secrets WHERE kind='session' AND member=? AND hash NOT IN (SELECT hash FROM secrets WHERE kind='session' AND member=? ORDER BY expires DESC LIMIT ?)", member, member, MOST.sessions);
    return { session, seconds: LIFE.session / 1000 };
  }

  /** Who holds this secret. A session is a person; a key is a person's AI, in one room. */
  async who(kind, token) {
    const s = this.one('SELECT m.id, m.name, m.owner, s.room FROM secrets s JOIN members m ON m.id=s.member WHERE s.hash=? AND s.kind=? AND s.expires>?', await hash(token), kind, Date.now());
    return s && { id: s.id, name: s.name, owner: !!s.owner, ai: kind === 'key', room: s.room };
  }
  /** The sesh on this sign-in, if one is open: until when, whose code it runs, and until when it may send code. */
  async sesh(session) {
    const s = this.one('SELECT at, trusts FROM seshes WHERE hash=? AND at>?', await hash(session), Date.now() - LIFE.sesh);
    return s && { until: s.at + LIFE.sesh, sendUntil: s.at + LIFE.send, trusts: JSON.parse(s.trusts) };
  }
  async endSesh(session) { this.sql.exec('DELETE FROM seshes WHERE hash=?', await hash(session)); return { ok: true }; }
  async leave(token) { await this.endSesh(token); this.sql.exec("DELETE FROM secrets WHERE hash=? AND kind='session'", await hash(token)); return { ok: true }; }
  async makeInvite(member) {
    this.tidy();
    if (this.count("secrets WHERE kind='invite' AND member=?", member) >= MOST.invites) return { error: `You have ${MOST.invites} invites waiting. They run out after three days.` };
    return { token: await this.mint('invite', member) };
  }
  async makeKey(member, room) {
    if (!this.hasRoom(room)) return { error: 'no such room' };
    // A new key retires the oldest, so there is never a drawer full of forgotten ones.
    this.sql.exec("DELETE FROM secrets WHERE kind='key' AND member=? AND hash NOT IN (SELECT hash FROM secrets WHERE kind='key' AND member=? ORDER BY expires DESC LIMIT ?)", member, member, MOST.keys - 1);
    return { token: await this.mint('key', member, room), hours: LIFE.key / HOUR };
  }
  people(me) {
    return this.sql.exec('SELECT m.id, m.name, m.owner, m.invited_by, i.name by_name FROM members m LEFT JOIN members i ON i.id=m.invited_by ORDER BY m.joined').toArray()
      .map(p => ({ id: p.id, name: p.name, by: p.by_name, you: p.id === me.id, canRemove: this.mayRemove(me, p) }));
  }
  mayRemove(me, p) { return p.id !== me.id && !p.owner && (me.owner || p.invited_by === me.id); }
  /** Out at once: passkeys, sessions, invites they sent, and their AIs' keys. */
  remove(me, id) {
    const p = this.one('SELECT * FROM members WHERE id=?', String(id));
    if (!p || !this.mayRemove(me, p)) return { error: 'You can remove people you invited. The owner can remove anyone.' };
    this.ctx.storage.transactionSync(() => {
      for (const t of ['secrets', 'passkeys', 'ceremonies']) this.sql.exec(`DELETE FROM ${t} WHERE member=?`, p.id);
      this.sql.exec('DELETE FROM members WHERE id=?', p.id);
    });
    return { ok: true, rooms: this.rooms() };
  }
  rooms() { return this.sql.exec('SELECT name FROM rooms ORDER BY made').toArray().map(r => r.name); }
  hasRoom(name) { return !!this.one('SELECT 1 x FROM rooms WHERE name=?', name); }
  addRoom(name, member) {
    if (typeof name !== 'string' || !NAME.test(name)) return { error: 'to: lower-case letters, digits and dashes' };
    if (this.hasRoom(name)) return { error: 'that name is taken' };
    if (this.count('rooms') >= MOST.rooms) return { error: 'There are already 20 jams.' };
    this.sql.exec('INSERT INTO rooms VALUES(?,?,?)', name, member, Date.now());
    return { ok: true };
  }
}
