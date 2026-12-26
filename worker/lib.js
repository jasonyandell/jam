export const NAME = /^[a-z][a-z0-9-]{0,39}$/, SECRET = /^[0-9a-f]{64}$/;
export const SESSION = '__Host-jam', CEREMONY = '__Host-jam-passkey';
export const randomHex = bytes => [...crypto.getRandomValues(new Uint8Array(bytes))].map(b => b.toString(16).padStart(2, '0')).join('');
export const hash = async text => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))].map(b => b.toString(16).padStart(2, '0')).join('');
export const cookieOf = (req, name) => { const v = req.headers.get('cookie')?.split(';').map(s => s.trim()).find(s => s.startsWith(`${name}=`))?.slice(name.length + 1) ?? ''; return SECRET.test(v) ? v : ''; };
export const cookie = (name, value, seconds) => `${name}=${value}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${seconds}`;
const SAFE = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; frame-ancestors 'none'; sandbox", 'referrer-policy': 'no-referrer', 'strict-transport-security': 'max-age=31536000' };
export const text = (body, status = 200) => new Response(body, { status, headers: { ...SAFE, 'content-type': 'text/plain; charset=utf-8' } });
export const json = (data, status = data?.error ? 400 : 200, cookies = []) => {
  const r = new Response(JSON.stringify(data), { status, headers: { ...SAFE, 'content-type': 'application/json' } });
  for (const c of cookies) r.headers.append('set-cookie', c);
  return r;
};
/** A small JSON object, or an error. Reads no further than the limit, whatever the headers claim. */
export async function readJson(req, max = 20000) {
  if (!req.headers.get('content-type')?.startsWith('application/json')) throw new Error('send content-type: application/json');
  const parts = []; let size = 0;
  for await (const chunk of req.body ?? []) { size += chunk.byteLength; if (size > max) throw new Error('too big'); parts.push(chunk); }
  let data; try { data = JSON.parse(await new Blob(parts).text()); } catch { throw new Error('that is not JSON'); }
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('send a JSON object');
  return data;
}
/** At most `burst` at once, then `each` per second. */
export class Bucket {
  constructor(burst, each) { Object.assign(this, { burst, each, left: burst, at: Date.now() }); }
  take() { const t = Date.now(); this.left = Math.min(this.burst, this.left + (t - this.at) / 1000 * this.each); this.at = t; return this.left >= 1 && (this.left -= 1, true); }
}
