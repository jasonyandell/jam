// Inside the sound box: one Worker per mod, so a mod that hangs can be stopped alone. WORKER is put here by build.mjs.
const url = URL.createObjectURL(new Blob([WORKER], { type: 'text/javascript' })), all = new Map();
addEventListener('message', ({ data: d, source }) => {
  if (source !== parent) return;
  if (d.close) { all.get(d.box)?.terminate(); all.delete(d.box); return; }
  let w = all.get(d.box);
  if (!w) { w = new Worker(url); w.onmessage = e => parent.postMessage({ ...e.data, box: d.box }, '*'); all.set(d.box, w); }
  w.postMessage(d);
});
