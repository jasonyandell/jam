// The sound thing: lets sounds in, and gives each layer its own strip (gain, tone, space).
import { menu } from './menu.js';

export function makeSpeakers() {
  const ctx = new AudioContext(), master = ctx.createGain(), limit = ctx.createDynamicsCompressor(), meter = ctx.createAnalyser();
  limit.threshold.value = -10; limit.ratio.value = 12; master.gain.value = 0.75;
  master.connect(limit).connect(meter).connect(ctx.destination);
  const reverb = ctx.createConvolver(), tail = ctx.createBuffer(2, ctx.sampleRate * 2.2, ctx.sampleRate);
  for (const c of [0, 1]) { const d = tail.getChannelData(c); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 3; }
  reverb.buffer = tail; reverb.connect(master);
  const strips = new Map();
  const strip = id => {
    if (!strips.has(id)) {
      const input = ctx.createBiquadFilter(), gain = ctx.createGain(), send = ctx.createGain();
      input.type = 'lowpass'; input.connect(gain).connect(master); gain.connect(send).connect(reverb);
      strips.set(id, { input, gain, send });
    }
    return strips.get(id);
  };
  const samples = new Float32Array(meter.fftSize);
  return {
    ctx, start: () => ctx.resume(),
    set(id, k) {
      const s = strip(id), t = ctx.currentTime;
      s.gain.gain.setTargetAtTime(k.gain, t, 0.03); s.send.gain.setTargetAtTime(k.space, t, 0.03);
      s.input.frequency.setTargetAtTime(120 * 150 ** k.tone, t, 0.03);
    },
    drop(id) { const s = strips.get(id); if (s) { s.input.disconnect(); s.gain.disconnect(); s.send.disconnect(); strips.delete(id); } },
    /** Play one note `inMs` from now. */
    play(id, n, inMs) {
      const sound = Object.hasOwn(menu, n.s) ? menu[n.s] : null;
      if (!sound || ctx.state !== 'running') return;
      sound(ctx, strip(id).input, { time: ctx.currentTime + Math.max(0, inMs) / 1000, dur: n.dur, vel: n.vel, freq: 440 * 2 ** ((n.note - 69) / 12) });
    },
    level() { meter.getFloatTimeDomainData(samples); let p = 0; for (const x of samples) p = Math.max(p, Math.abs(x)); return p; },
  };
}
