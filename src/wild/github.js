// Bring a mod from GitHub, as it was at one exact commit, so it cannot change after it is sent.
const NAME = /^[\w.-]{1,100}$/;
export async function fromGitHub(link) {
  const u = new URL(link), [owner, repo, kind, ref, ...path] = u.pathname.slice(1).split('/').map(decodeURIComponent);
  if (u.hostname !== 'github.com' || kind !== 'blob' || !path.length || ![owner, repo, ref, ...path].every(p => NAME.test(p) && p !== '..')) throw new Error('Use a link to one file on github.com. Branch names with a slash do not work.');
  const found = await fetch(`https://api.github.com/repos/${owner}/${repo}/commits/${ref}`, { headers: { accept: 'application/vnd.github.sha' } });
  const commit = found.ok ? (await found.text()).trim() : '';
  if (!/^[0-9a-f]{40}$/.test(commit)) throw new Error(found.status === 403 ? 'GitHub says slow down. Try again later.' : 'GitHub does not show that file. Private repos do not work.');
  const file = await fetch(`https://raw.githubusercontent.com/${owner}/${repo}/${commit}/${path.join('/')}`);
  if (!file.ok) throw new Error('GitHub does not show that file.');
  return { code: await file.text(), source: { owner, repo, commit, path: path.join('/'), ref } };
}
