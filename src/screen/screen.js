// The screen: shows the look that is on. Looks run in a frame with no origin and no network.
export async function makeScreen(onTrouble) {
  const frame = document.createElement('iframe');
  frame.setAttribute('sandbox', 'allow-scripts'); frame.id = 'screen'; frame.src = '/screen'; frame.tabIndex = -1;
  const post = m => frame.contentWindow.postMessage(m, '*');
  let shown = null, showing = null;
  const ready = new Promise(r => addEventListener('message', e => {
    if (e.source !== frame.contentWindow) return;
    if (e.data.ready) r();
    if (e.data.error && e.data.look === shown) onTrouble(showing.id, showing.code, e.data.error);
  }));
  document.body.prepend(frame);
  await Promise.race([ready, new Promise((_, no) => setTimeout(() => no(new Error('no graphics here')), 10000))]);
  return {
    show(look) { const key = look ? `${look.id} ${look.code}` : ''; if (key === shown) return; shown = key; showing = look; post({ key, code: look?.code ?? '' }); },
    hit: (names, inMs) => post({ hit: names, inMs: Math.max(0, inMs) }),
    clock: (bar, ms, level) => post({ clock: { bar, ms }, level }),
  };
}
