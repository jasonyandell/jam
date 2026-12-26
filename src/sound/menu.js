// The menu: every sound the room can make. A sound is (ctx, out, n) => void, where n is
// { time, dur, freq, vel }. Add one here and every mod can use it by name.
const env = (ctx, out, t, peak, attack, decay) => {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(Math.max(peak, 0.0002), t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  g.connect(out); return g;
};
const osc = (ctx, out, type, freq, t, len, detune = 0) => {
  const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t); o.detune.value = detune;
  o.connect(out); o.start(t); o.stop(t + len + 0.05); return o;
};
const filter = (ctx, out, type, freq, q = 1) => { const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q; f.connect(out); return f; };
let hiss;
const noise = (ctx, out, t, len) => {
  if (!hiss) { hiss = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate); const d = hiss.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  const s = ctx.createBufferSource(); s.buffer = hiss; s.loop = true; s.connect(out); s.start(t, Math.random() * 0.5); s.stop(t + len + 0.05);
};
const hat = len => (ctx, out, n) => noise(ctx, filter(ctx, env(ctx, out, n.time, 0.28 * n.vel, 0.001, len), 'highpass', 7500), n.time, len);

export const menu = {
  bd: (ctx, out, n) => { const o = osc(ctx, env(ctx, out, n.time, 0.95 * n.vel, 0.002, 0.32), 'sine', 150, n.time, 0.35); o.frequency.exponentialRampToValueAtTime(44, n.time + 0.09); },
  sd: (ctx, out, n) => { noise(ctx, filter(ctx, env(ctx, out, n.time, 0.45 * n.vel, 0.001, 0.16), 'highpass', 1400), n.time, 0.2); osc(ctx, env(ctx, out, n.time, 0.4 * n.vel, 0.001, 0.1), 'triangle', 190, n.time, 0.12); },
  cp: (ctx, out, n) => { for (const d of [0, 0.012, 0.026]) noise(ctx, filter(ctx, env(ctx, out, n.time + d, 0.4 * n.vel, 0.001, d ? 0.12 : 0.02), 'bandpass', 1500, 1.2), n.time + d, 0.14); },
  hh: hat(0.045),
  oh: hat(0.28),
  tom: (ctx, out, n) => { const o = osc(ctx, env(ctx, out, n.time, 0.6 * n.vel, 0.002, 0.3), 'sine', n.freq, n.time, 0.32); o.frequency.exponentialRampToValueAtTime(n.freq * 0.55, n.time + 0.2); },
  bass: (ctx, out, n) => { const len = Math.max(0.12, n.dur), f = filter(ctx, env(ctx, out, n.time, 0.5 * n.vel, 0.005, len), 'lowpass', 900, 6); f.frequency.setValueAtTime(1100, n.time); f.frequency.exponentialRampToValueAtTime(180, n.time + len); osc(ctx, f, 'sawtooth', n.freq, n.time, len); osc(ctx, f, 'square', n.freq / 2, n.time, len); },
  pluck: (ctx, out, n) => { const f = filter(ctx, env(ctx, out, n.time, 0.32 * n.vel, 0.002, 0.4), 'lowpass', 3200, 2); f.frequency.setValueAtTime(4200, n.time); f.frequency.exponentialRampToValueAtTime(500, n.time + 0.25); osc(ctx, f, 'sawtooth', n.freq, n.time, 0.42); osc(ctx, f, 'triangle', n.freq, n.time, 0.42, 7); },
  lead: (ctx, out, n) => { const len = Math.max(0.1, n.dur) + 0.08, g = env(ctx, out, n.time, 0.2 * n.vel, 0.015, len); osc(ctx, g, 'square', n.freq, n.time, len, -5); osc(ctx, g, 'sawtooth', n.freq, n.time, len, 5); },
  bell: (ctx, out, n) => { osc(ctx, env(ctx, out, n.time, 0.26 * n.vel, 0.001, 1.4), 'sine', n.freq, n.time, 1.45); osc(ctx, env(ctx, out, n.time, 0.12 * n.vel, 0.001, 0.5), 'sine', n.freq * 2.76, n.time, 0.55); },
  pad: (ctx, out, n) => { const len = Math.max(0.4, n.dur), g = ctx.createGain(), t = n.time; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.11 * n.vel, t + len * 0.3); g.gain.setValueAtTime(0.11 * n.vel, t + len * 0.8); g.gain.linearRampToValueAtTime(0, t + len + 0.3); g.connect(out); const f = filter(ctx, g, 'lowpass', 1500); for (const d of [-9, 0, 9]) osc(ctx, f, 'sawtooth', n.freq, t, len + 0.3, d); },
};
export const DRUMS = ['bd', 'sd', 'cp', 'hh', 'oh'];
