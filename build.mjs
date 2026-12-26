// Builds the page and the two boxes into dist/. The boxes are single files whose one script is named by its hash, so
// nothing else can run in them.
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { build } from 'esbuild';
const js = async (entry, define = {}) => (await build({ entryPoints: [entry], bundle: true, write: false, minify: true, format: 'iife', legalComments: 'none', define: { global: 'globalThis', ...define }, logLevel: 'error' })).outputFiles[0].text;
const hashed = s => `'sha256-${createHash('sha256').update(s).digest('base64')}'`;
const inline = s => s.replace(/<(?=\/script|script|!--)/gi, '\\x3c');
// The jam, and the other address, where wild mods run. They must never be the same origin.
const JAM = process.env.JAM ?? 'https://jam.texas42.workers.dev', WILD = process.env.WILD ?? 'https://jam-wild.texas42.workers.dev';
if (new URL(JAM).origin !== JAM || new URL(WILD).origin !== WILD || JAM === WILD) throw new Error('JAM and WILD must be two different origins');
rmSync('dist', { recursive: true, force: true }); mkdirSync('dist');

writeFileSync('dist/app.js', await js('src/ui/app.js', { WILD: JSON.stringify(WILD), BINAURAL: JSON.stringify(readFileSync('examples/binaural.js', 'utf8')) }));
const box = inline(await js('src/mods/box-inside.js', { WORKER: JSON.stringify(await js('src/mods/worker.js')) }));
const screen = inline(await js('src/screen/inside.js'));
const css = 'body{margin:0;overflow:hidden;background:#000}canvas{width:100vw;height:100vh;display:block}';
writeFileSync('dist/box.html', `<!doctype html><meta charset="utf-8"><title>sound box</title><script>${box}</script>`);
writeFileSync('dist/screen.html', `<!doctype html><meta charset="utf-8"><title>screen</title><style>${css}</style><body><script>${screen}</script>`);
cpSync('src/ui/index.html', 'dist/index.html'); cpSync('src/ui/style.css', 'dist/style.css');

const none = "default-src 'none'; base-uri 'none'; form-action 'none'";
writeFileSync('dist/_headers', `/*
  Content-Security-Policy: ${none}; script-src 'self'; style-src 'self'; connect-src 'self' https://api.github.com https://raw.githubusercontent.com; frame-src 'self' ${WILD}; frame-ancestors 'none'
  X-Content-Type-Options: nosniff
  Referrer-Policy: no-referrer
  Strict-Transport-Security: max-age=31536000
  Cross-Origin-Opener-Policy: same-origin
  Permissions-Policy: camera=(), microphone=(), geolocation=(), usb=(), payment=(), publickey-credentials-get=(self), publickey-credentials-create=(self)
/box
  ! Content-Security-Policy
  Content-Security-Policy: ${none}; script-src ${hashed(box)} blob:; worker-src blob:; frame-ancestors 'self'; sandbox allow-scripts
/screen
  ! Content-Security-Policy
  Content-Security-Policy: ${none}; script-src ${hashed(screen)} 'unsafe-eval'; style-src ${hashed(css)}; frame-ancestors 'self'; sandbox allow-scripts
`);

rmSync('dist-wild', { recursive: true, force: true }); mkdirSync('dist-wild');
const host = inline(await js('src/wild/host.js', { JAM: JSON.stringify(JAM), PRELUDE: JSON.stringify(inline(await js('src/wild/prelude.js'))) }));
writeFileSync('dist-wild/index.html', `<!doctype html><meta charset="utf-8"><title>wild</title><script>${host}</script>`);
// Loose on purpose: this is where any code may run. Only the jam may frame it, and it is sandboxed even if opened alone.
// Origin-Agent-Cluster gives it its own process in Chrome. Without it, a mod stuck in a loop freezes the jam's page too.
writeFileSync('dist-wild/_headers', `/*
  Content-Security-Policy: frame-ancestors ${JAM}; sandbox allow-scripts
  Origin-Agent-Cluster: ?1
  X-Content-Type-Options: nosniff
  Referrer-Policy: no-referrer
  Strict-Transport-Security: max-age=31536000
`);
