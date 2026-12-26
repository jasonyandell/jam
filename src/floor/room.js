// The room. One pure function decides everything that happens in a jam. It reads no clock: `now` comes in with the
// command. Anything you would hear lands on a bar line, at least LEAD ms away so every browser has time to get ready.
import { read } from '../mods/script.js';
export const LEAD = 600;
export const LIMITS = { layers: 24, wild: 6, wildCode: 300000, code: 4000, text: 300, says: 30 };
export const KNOBS = { gain: 0.8, tone: 1, space: 0.15 };

export const newRoom = now => ({ clock: [{ bar: 0, ms: now, bpm: 112 }], layers: {}, says: [] });

// Clock: a list of tempo changes. A bar is four beats, and one Strudel cycle.
const barMs = bpm => 240000 / bpm;
const lastWhere = (list, ok) => { for (let i = list.length - 1; i > 0; i--) if (ok(list[i])) return list[i]; return list[0]; };
export const barAt = (clock, ms) => { const c = lastWhere(clock, c => c.ms <= ms); return c.bar + (ms - c.ms) / barMs(c.bpm); };
export const msAt = (clock, bar) => { const c = lastWhere(clock, c => c.bar <= bar); return c.ms + (bar - c.bar) * barMs(c.bpm); };
export const nextBar = (clock, now) => Math.floor(barAt(clock, now + LEAD)) + 1;

// A lane is a value that changes on bar lines: [{ from, value }]. Before its first change it has no value.
export const valueAt = (lane, bar) => { let v; for (const c of lane) if (c.from <= bar) v = c.value; return v; };
const change = (lane, from, value, bar) => {
  const kept = lane.filter(c => c.from < from), current = kept.filter(c => c.from <= bar).length - 1;
  return [...kept.slice(Math.max(0, current - 1)), { from, value }];
};

const fail = error => ({ error });
const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

/** `who` comes from the lock on the door, never from the command: { id, name, ai }. */
export function reduce(room, cmd, now, who) {
  const by = who.name, mine = l => l.owner === who.id && l.ai === !!who.ai;
  const from = nextBar(room.clock, now), bar = Math.floor(barAt(room.clock, now));
  const id = text(cmd.id, 40), layer = Object.hasOwn(room.layers, id) ? room.layers[id] : null;
  const put = next => ({ ...room, layers: { ...room.layers, [id]: next } });
  // An AI plays its own layers. It may bring anything in or out and turn knobs, but not rewrite or remove what others made.
  if (who.ai && (cmd.do === 'tempo' || cmd.do === 'trouble')) return fail('that one is for people');
  if (who.ai && layer && (cmd.do === 'send' || cmd.do === 'drop') && !mine(layer)) return fail(`${id} is someone else's: send yours under a new id`);
  switch (cmd.do) {
    // New code: a mod. Everything else below is a control.
    case 'send': {
      if (!/^[a-z][a-z0-9-]{0,39}$/.test(id)) return fail('id: lower-case letters, digits and dashes, starting with a letter');
      if (id === 'constructor') return fail('pick another id');
      const kind = cmd.kind ?? layer?.kind ?? 'sound';
      // Wild mods are any code at all, so the room holds only the hash of one, and only the door can put it there (who.wild).
      if (kind === 'wild') {
        if (!who.wild || who.ai || !/^[0-9a-f]{64}$/.test(cmd.code)) return fail('wild mods come in through the sesh');
        if (layer && layer.owner !== who.id) return fail(`${id} is someone else's: use a new name`);
        if (!layer && Object.values(room.layers).filter(l => l.kind === 'wild').length >= LIMITS.wild) return fail(`${LIMITS.wild} wild mods is plenty: remove one first`);
      } else if (typeof cmd.code !== 'string' || !cmd.code.trim()) return fail('code: the mod, as text');
      if (cmd.code.length > LIMITS.code) return fail(`code: at most ${LIMITS.code} characters`);
      if (!['sound', 'look', 'wild'].includes(kind)) return fail('kind: sound or look');
      if (layer && layer.kind !== kind) return fail(`${id} is already a ${layer.kind}`);
      if (!layer && Object.keys(room.layers).length >= LIMITS.layers) return fail('the room is full: drop a layer first');
      if (kind !== 'wild') try { read(kind, cmd.code); } catch (e) { return fail(e.message); }
      const old = layer ?? { id, kind, code: [], on: [], knobs: KNOBS };
      const on = cmd.on ?? valueAt(old.on, Infinity) ?? true;
      return { room: put({ ...old, title: text(cmd.title, 60) || old.title || id, by, owner: who.id, ai: !!who.ai, trouble: null, ...(kind === 'wild' ? { source: cmd.source ?? null } : {}),
        code: change(old.code, from, cmd.code, bar), on: change(old.on, from, !!on, bar) }), from };
    }
    case 'on': case 'off':
      if (!layer) return fail('no such layer');
      if (layer.kind === 'wild' && who.ai && cmd.do === 'on') return fail('a person has to start wild code');
      return { room: put({ ...layer, on: change(layer.on, from, cmd.do === 'on', bar) }), from };
    case 'drop': {
      if (!layer) return fail('no such layer');
      const { [id]: _, ...layers } = room.layers;
      return { room: { ...room, layers } };
    }
    case 'turn':
      if (!layer) return fail('no such layer');
      if (!Object.hasOwn(KNOBS, cmd.knob) || !Number.isFinite(cmd.to)) return fail(`knob: ${Object.keys(KNOBS).join(', ')}; to: 0 to 1`);
      return { room: put({ ...layer, knobs: { ...layer.knobs, [cmd.knob]: Math.min(1, Math.max(0, cmd.to)) } }) };
    // The big button: every wild mod is off for everyone, now, not on the bar.
    case 'stop':
      return { room: { ...room, layers: Object.fromEntries(Object.entries(room.layers).map(([k, l]) => [k, l.kind === 'wild' ? { ...l, on: [{ from: 0, value: false }] } : l])) } };
    case 'tempo': {
      if (!Number.isFinite(cmd.bpm) || cmd.bpm < 40 || cmd.bpm > 220) return fail('bpm: 40 to 220');
      const kept = room.clock.filter(c => c.bar < from).slice(-2);
      return { room: { ...room, clock: [...kept, { bar: from, ms: msAt(kept, from), bpm: cmd.bpm }] }, from };
    }
    case 'say': {
      const words = text(cmd.text, LIMITS.text);
      return words ? { room: { ...room, says: [...room.says, { by, text: words }].slice(-LIMITS.says) } } : fail('text: something to say');
    }
    // A browser could not play a mod. Only about the code it tried, so a late report cannot blame the fix.
    case 'trouble':
      if (!layer || cmd.code !== valueAt(layer.code, Infinity)) return fail('that code is gone');
      return { room: put({ ...layer, trouble: text(cmd.text, LIMITS.text) || 'it broke' }) };
    default: return fail('do: send, on, off, drop, turn, tempo or say');
  }
}
