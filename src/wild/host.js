// The page at the other address. It waits for the jam, and only the jam, to hand it one wild mod, then becomes that mod.
const inScript = s => s.replace(/<(?=\/script|script|!--)/gi, '\\x3c');
addEventListener('message', e => {
  if (parent === self || e.source !== parent || e.origin !== JAM || typeof e.data?.code !== 'string') return;
  const { code, base, knobs } = e.data, page = /^\s*</.test(code);
  const head = `<!doctype html><meta charset="utf-8">${base ? `<base href="${base.replace(/["<>&]/g, '')}">` : ''}<script>JAM_START=${inScript(JSON.stringify({ jam: JAM, knobs }))};${PRELUDE}</script>`;
  document.open();
  document.write(page ? head + code : `${head}<style>body{margin:0;background:#000;color:#fff}</style><body><script type="module">${code.replace(/<\/script/gi, '<\\/script')}</script>`);
  document.close();
});
if (parent !== self) parent.postMessage({ hello: 1 }, JAM);
