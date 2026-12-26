import test from 'node:test';
import assert from 'node:assert/strict';
import { newRoom, reduce, barAt, msAt, valueAt, nextBar, LEAD } from '../src/floor/room.js';
const ann = { id: 'a', name: 'Ann' }, annsAi = { id: 'a', name: "Claude (Ann's)", ai: true }, bob = { id: 'b', name: 'Bob' };
const T = 1_000_000, bar = 240000 / 112;
const go = (room, cmd, now) => { const r = reduce(room, cmd, now, ann); assert.equal(r.error, undefined); return r; };
const withDrums = () => go(newRoom(T), { do: 'send', id: 'drums', code: 's("bd")' }, T + 10).room;

test('changes land on a bar line, never sooner than LEAD', () => {
  for (const ms of [0, 1, bar - LEAD - 1, bar - LEAD + 1, bar - 1]) {
    const n = nextBar(newRoom(T).clock, T + ms), wait = msAt(newRoom(T).clock, n) - (T + ms);
    assert.ok(Number.isInteger(n) && wait >= LEAD - 0.01 && wait <= bar + LEAD);
  }
});
test('old code plays until the new code comes in', () => {
  const now = T + bar * 5.1, r = go(withDrums(), { do: 'send', id: 'drums', code: 's("sd")' }, now), l = r.room.layers.drums;
  assert.equal(valueAt(l.code, r.from - 1), 's("bd")'); assert.equal(valueAt(l.code, r.from), 's("sd")');
});
test('an off layer stays off when its code changes', () => {
  let r = go(withDrums(), { do: 'off', id: 'drums' }, T + bar * 3); r = go(r.room, { do: 'send', id: 'drums', code: 's("hh")' }, T + bar * 6);
  assert.equal(valueAt(r.room.layers.drums.on, Infinity), false);
});
test('a tempo change bends nothing before its bar, and the clock stays continuous', () => {
  let room = newRoom(T);
  for (const [i, bpm] of [90, 180, 60, 140].entries()) {
    const now = T + 9000 * (i + 1), before = barAt(room.clock, now), r = go(room, { do: 'tempo', bpm }, now); room = r.room;
    assert.ok(Math.abs(barAt(room.clock, now) - before) < 1e-9);
    assert.ok(Math.abs(barAt(room.clock, msAt(room.clock, r.from)) - r.from) < 1e-9);
  }
});
test('lanes stay short however long the jam runs', () => {
  let room = withDrums(); for (let i = 1; i < 200; i++) room = go(room, { do: i % 2 ? 'off' : 'on', id: 'drums' }, T + i * 700).room;
  assert.ok(room.layers.drums.on.length <= 4);
});
test('late trouble does not blame the fix', () => {
  const room = go(withDrums(), { do: 'send', id: 'drums', code: 's("cp")' }, T + 9000).room;
  assert.ok(reduce(room, { do: 'trouble', id: 'drums', code: 's("bd")', text: 'no' }, T + 9100, ann).error);
  assert.equal(go(room, { do: 'trouble', id: 'drums', code: 's("cp")', text: 'no' }, T + 9100).room.layers.drums.trouble, 'no');
});
test('nonsense is refused', () => {
  for (const c of [{}, { do: 'on', id: '__proto__' }, { do: 'send', id: 'A b', code: 'x' }, { do: 'send', id: 'x', code: 'fetch("x")' }, { do: 'turn', id: 'drums', knob: 'gain', to: 'loud' }, { do: 'tempo', bpm: 9999 }])
    assert.ok(reduce(withDrums(), c, T, ann).error);
});
test('names come from the lock, not the command', () => assert.equal(go(newRoom(T), { do: 'say', text: 'hi', by: 'Bob' }, T).room.says[0].by, 'Ann'));
test('wild code comes only from the door, and one button stops it all', () => {
  const h = 'a'.repeat(64), wild = { do: 'send', id: 'w', kind: 'wild', code: h }, t = T + 9000;
  for (const who of [ann, annsAi, { ...annsAi, wild: true }]) assert.ok(reduce(withDrums(), wild, t, who).error);
  const { room } = reduce(withDrums(), wild, t, { ...ann, wild: true });
  assert.ok(reduce(room, { ...wild, code: 'alert(1)' }, t, { ...ann, wild: true }).error);
  assert.ok(reduce(room, { ...wild, code: 'b'.repeat(64) }, t, { ...bob, wild: true }).error);
  assert.ok(reduce(room, { do: 'send', id: 'w', code: 's("bd")' }, t, ann).error);
  const stopped = go(room, { do: 'stop' }, t).room;
  for (const bar of [0, 5, Infinity]) assert.equal(valueAt(stopped.layers.w.on, bar), false);
  assert.equal(valueAt(stopped.layers.drums.on, Infinity), true);
  assert.ok(reduce(stopped, { do: 'on', id: 'w' }, t, annsAi).error); assert.ok(reduce(stopped, { do: 'on', id: 'w' }, t, bob).room);
});
test('an AI plays its own layers and leaves the rest alone', () => {
  const room = withDrums(), ai = c => reduce(room, c, T + 9000, annsAi);
  for (const c of [{ do: 'send', id: 'drums', code: 's("cp")' }, { do: 'drop', id: 'drums' }, { do: 'tempo', bpm: 90 }, { do: 'trouble', id: 'drums', code: 's("bd")' }]) assert.ok(ai(c).error);
  for (const c of [{ do: 'off', id: 'drums' }, { do: 'turn', id: 'drums', knob: 'gain', to: 0.2 }, { do: 'say', text: 'hi' }]) assert.ok(ai(c).room);
  const own = ai({ do: 'send', id: 'rain', code: 's("hh")' }).room;
  assert.ok(reduce(own, { do: 'send', id: 'rain', code: 's("oh")' }, T + 9100, annsAi).room);
  assert.ok(reduce(own, { do: 'drop', id: 'rain' }, T + 9100, bob).room);
});
