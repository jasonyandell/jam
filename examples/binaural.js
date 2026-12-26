// Binaural: a slightly different tone in each ear. The slow throb is made in your head. Wear headphones.
// It keeps no time at all. The room only pushes it around: drums widen the gap, and the tone knob lifts the pitch.
const { audio, out } = jam;
const ears = [-1, 1].map(side => {
  const tone = audio.createOscillator(), pan = audio.createStereoPanner(), gain = audio.createGain();
  pan.pan.value = side; gain.gain.value = 0.12;
  tone.connect(gain).connect(pan).connect(out); tone.start();
  return tone;
});
let push = 0;
jam.onNote(n => { if (n.s === 'bd') push = 5; });
document.body.innerHTML = '<p style="font:20px system-ui;color:#fff;text-align:center;margin-top:12vh"></p>';
setInterval(() => {
  const t = audio.currentTime, low = 90 + 80 * jam.knobs.tone + 13 * Math.sin(t / 17) + 7 * Math.sin(t / 5.3), gap = 4 + 2 * Math.sin(t / 11) + push;
  push *= 0.9;
  ears[0].frequency.setTargetAtTime(low, t, 0.2); ears[1].frequency.setTargetAtTime(low + gap, t, 0.2);
  document.querySelector('p').textContent = `left ${low.toFixed(1)}   right ${(low + gap).toFixed(1)}   in your head ${gap.toFixed(1)}`;
}, 100);
