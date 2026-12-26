// The screen: shows the look that is on. Looks run in a frame with no origin and no network.
const inside = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval'; style-src 'unsafe-inline'">
<style>body{margin:0;overflow:hidden;background:#000}canvas{width:100vw;height:100vh;display:block}</style><body>
<script>onmessage = e => { if (e.source === parent && e.data.src) { onmessage = null; (0, eval)(e.data.src); } }</script>`;

export async function makeScreen(onTrouble) {
  const src = await (await fetch('/build/screen.js')).text();
  const frame = document.createElement('iframe');
  frame.setAttribute('sandbox', 'allow-scripts'); frame.id = 'screen'; frame.srcdoc = inside; frame.tabIndex = -1;
  const loaded = new Promise(r => { frame.onload = r; });
  document.body.prepend(frame); await loaded;
  const post = m => frame.contentWindow.postMessage(m, '*');
  let shown = null, showing = null;
  const ready = new Promise(r => addEventListener('message', e => {
    if (e.source !== frame.contentWindow) return;
    if (e.data.ready) r();
    if (e.data.error && e.data.look === shown) onTrouble(showing.id, showing.code, e.data.error);
  }));
  post({ src });
  await Promise.race([ready, new Promise((_, no) => setTimeout(() => no(new Error('no graphics here')), 5000))]);
  return {
    show(look) { const key = look ? `${look.id} ${look.code}` : ''; if (key === shown) return; shown = key; showing = look; post({ key, code: look?.code ?? '' }); },
    hit: (names, inMs) => post({ hit: names, inMs: Math.max(0, inMs) }),
    clock: (bar, ms, level) => post({ clock: { bar, ms }, level }),
  };
}
