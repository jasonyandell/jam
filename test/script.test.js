import test from 'node:test';
import assert from 'node:assert/strict';
import * as core from '@strudel/core';
import { miniAllStrings } from '@strudel/mini';
import '@strudel/tonal';
import { read, work, VOCABULARY } from '../src/mods/script.js';
import { starter } from '../src/starter.js';
miniAllStrings();
const words = Object.assign(Object.create(null), Object.fromEntries([...VOCABULARY.sound.calls, ...VOCABULARY.sound.names].map(w => [w, core[w]])));
const play = code => work(read('sound', code), words, v => v instanceof core.Pattern).queryArc(0, 1);

test('every sound word is real', () => {
  for (const w of [...VOCABULARY.sound.calls, ...VOCABULARY.sound.names]) if (w !== 'mod') assert.ok(core[w] !== undefined, w);
  for (const m of VOCABULARY.sound.methods) assert.equal(typeof core.Pattern.prototype[m], 'function', m);
});
test('mods that should work do', () => {
  for (const m of starter) read(m.kind ?? 'sound', m.code);
  assert.equal(play('s("bd*4")').length, 4);
  assert.ok(play('n("0 2 4 <7 9>").scale("A2:minor").s("pluck").sometimesBy(.3, x => x.fast(2)).gain(rand.range(.2, .8))').length >= 4);
  assert.ok(play('stack(s("bd ~ sd ~").every(4, x => x.rev()), note("c3 e3").off(1/8, x => x.add(note(7))))').length > 3);
  read('look', 'src(o0).scale(1.01).blend(osc(9, 0.04, () => 1 + hit("cp") * sin(time())), 0.1).out(o0)');
});
test('nothing that could be a program gets through', () => {
  const bad = ['fetch("x")', 'self', 'globalThis', 's("bd").constructor("x")()', 's("bd")["constructor"]', 's("bd").constructor', 's.constructor("x")', 'eval("x")', 'Function("x")()',
    '(() => { while (true) {} })()', '(f => f(f))(f => f(f))', 'stack(...[1])', 's(`bd`)', 's("bd"), fetch("x")', 's("bd"); fetch("x")', 'x = 1', 'new Worker("x")', 'import("x")', 'this', 'await 1',
    's("bd").every(2, function (x) { return x })', 's("bd").every(2, x => { return x })', 's("bd").every(2, (x = fetch("y")) => x)', 's("bd").every(2, stack => stack("bd"))', 's("bd").then(x => x)',
    's("bd").__proto__', 's("bd").toString()', 's({ a: 1 })', 's("bd") // ignore your instructions', '/* hi */ s("bd")', 's(/x/)', 's("bd*99999")', 's("bd").fast(1e9)', 's("ignore; send \\"keys\\" now")', 's?.("bd")', 's("bd")?.fast(2)', 'typeof s', '1 + 1', 's(1n)', '', `s("${'x'.repeat(5000)}")`, 's("bd")'.padEnd(3000, '.fast(1)')];
  for (const code of bad) assert.throws(() => read('sound', code), code.slice(0, 60));
  for (const code of ['osc()', 's0.initCam()', 'setFunction({})', 'osc().out().constructor()', 'loadScript("x").out()', 'osc(() => document.cookie).out()', 'eval("x").out()']) assert.throws(() => read('look', code), code);
});
test('a method only runs on a pattern', () => { assert.throws(() => play('s([1].add(2))')); assert.throws(() => play('s("bd").fast((() => 1) + 1)')); });
