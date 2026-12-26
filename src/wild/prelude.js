// What a wild mod gets: `jam`. It runs first inside the mod's own page. Everything here is a convenience for the mod,
// not a wall: the walls are the sandbox around this page and what the jam's page does with the messages it gets.
const START = globalThis.JAM_START, notes = [], bars = [];
let clock = { bar: 0, ms: 2000, at: performance.now() }, seen = -1, audio, out;
const post = m => parent.postMessage(m, START.jam);
const bar = () => clock.bar + (performance.now() - clock.at) / clock.ms;
globalThis.jam = {
  /** Bars since the jam began, with the fraction. */
  bar, get bpm() { return 240000 / clock.ms; },
  /** The knobs on your layer, 0 to 1. gain is already applied to `out`. */
  knobs: START.knobs,
  /** Hear every note in the room: { s, layer, note, dur, vel, inMs }. */
  onNote: f => { notes.push(f); }, onBar: f => { bars.push(f); },
  /** Play a sound from the room's menu: jam.play('bell', { note: 69, inMs: 0, dur: 0.5, vel: 1 }) */
  play: (s, n = {}) => post({ play: { s, note: 60, inMs: 0, dur: 0.3, vel: 1, ...n } }),
  /** Your own sound: connect to jam.out. */
  get audio() { if (!audio) { audio = new AudioContext(); out = audio.createGain(); out.gain.value = START.knobs.gain; out.connect(audio.destination); audio.resume(); } return audio; },
  get out() { return this.audio && out; },
};
addEventListener('message', e => {
  if (e.source !== parent || e.origin !== START.jam) return;
  const d = e.data;
  if (d.clock) { clock = { ...d.clock, at: performance.now() }; const b = Math.floor(clock.bar); if (b !== seen) { seen = b; for (const f of bars) f(b); } }
  if (d.note) for (const f of notes) f(d.note);
  if (d.knobs) { Object.assign(jam.knobs, d.knobs); out?.gain.setTargetAtTime(d.knobs.gain, audio.currentTime, 0.03); }
  if (d.ping) post({ pong: d.ping });
});
addEventListener('error', e => post({ broke: String(e.message).slice(0, 200) }));
addEventListener('unhandledrejection', e => post({ broke: String(e.reason?.message ?? e.reason).slice(0, 200) }));
post({ started: 1 });
