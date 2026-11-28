/**
 * Scheduled sync for Linked notes (run by .github/workflows/sync-linked-notes.yml):
 * for every link with auto-sync on, checks the source's latest commit; if it
 * changed, re-imports it (same code as the editor: src/notes-editor/linked.mjs),
 * commits everything in one commit and starts the Pages deploy (pushes made
 * with the Actions token don't trigger other workflows by themselves).
 *
 * Env: GITHUB_TOKEN, GITHUB_REPOSITORY (owner/repo), BRANCH (default main),
 *      ONLY (optional link slug), DRY=1 (print, don't commit).
 */
import { readFileSync } from 'node:fs';
import { Api, buildLink, inspect, MANIFEST, readLinks, stale, withEntry } from '../src/notes-editor/linked.mjs';

const [owner, repo] = String(process.env.GITHUB_REPOSITORY || 'ritiksharma142001/one-notes').split('/');
const branch = process.env.BRANCH || 'main';
const api = new Api(process.env.GITHUB_TOKEN);

let manifest = '';
try {
  manifest = readFileSync(MANIFEST, 'utf8');
} catch {
  console.log('No linked-notes.json — nothing linked yet.');
  process.exit(0);
}
const links = readLinks(manifest).filter((l) => l.auto !== false && (!process.env.ONLY || l.slug === process.env.ONLY));
const fetchText = async (url) => {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`Couldn't read ${url} (${r.status})`);
  return r.text();
};

const changes = [];
const updated = [];
for (const link of links) {
  try {
    const info = await inspect(api, { owner: link.owner, repo: link.repo, ref: link.ref, path: link.path });
    if (!stale(link, info)) {
      console.log(`✓ ${link.title}: up to date (${info.sha.slice(0, 7)})`);
      continue;
    }
    const built = await buildLink(info, link, fetchText, link);
    changes.push(...built.changes);
    manifest = withEntry(manifest, built.entry);
    updated.push(`${link.title} → ${info.sha.slice(0, 7)} (“${info.message}”)`);
    console.log(`↻ ${link.title}: ${link.sha.slice(0, 7)} → ${info.sha.slice(0, 7)}, ${built.files.length} files`);
  } catch (e) {
    console.log(`✗ ${link.title}: ${e.message}`);
    process.exitCode = 1;
  }
}
if (!changes.length) {
  console.log('Nothing to commit.');
  process.exit(process.exitCode || 0);
}
changes.push({ path: MANIFEST, text: manifest });
if (process.env.DRY) {
  console.log(`DRY: would commit ${changes.length} files.`);
  process.exit(0);
}

// One commit through the Git Data API (identical files are de-duplicated by Git).
const R = `/repos/${owner}/${repo}`;
const head = (await api.req(`${R}/git/ref/heads/${branch}`)).object.sha;
const base = await api.req(`${R}/git/commits/${head}`);
const tree = [];
for (const c of changes) {
  if (c.delete) tree.push({ path: c.path, mode: '100644', type: 'blob', sha: null });
  else tree.push({ path: c.path, mode: '100644', type: 'blob', content: c.text });
}
const newTree = await api.req(`${R}/git/trees`, { method: 'POST', body: { base_tree: base.tree.sha, tree } });
if (newTree.sha === base.tree.sha) {
  console.log('Sources moved on but the notes are identical — nothing to commit.');
  process.exit(0);
}
const message = `Sync linked notes\n\n${updated.map((u) => `- ${u}`).join('\n')}`;
const commit = await api.req(`${R}/git/commits`, { method: 'POST', body: { message, tree: newTree.sha, parents: [head] } });
await api.req(`${R}/git/refs/heads/${branch}`, { method: 'PATCH', body: { sha: commit.sha, force: false } });
console.log(`Committed ${commit.sha.slice(0, 7)}.`);
// Pushes with the Actions token don't start other workflows; with a personal token the push already does.
if (!process.env.NO_DISPATCH) {
  await api.req(`${R}/actions/workflows/deploy.yml/dispatches`, { method: 'POST', body: { ref: branch } });
  console.log('Started the GitHub Pages deploy.');
}
