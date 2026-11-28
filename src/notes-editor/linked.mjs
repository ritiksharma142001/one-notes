/**
 * Linked notes: Markdown from any public GitHub repo (a whole repo, a folder
 * or one file) copied into One Notes under docs/linked/<name>/ and kept in
 * sync. Used by the editor (browser, "Linked notes") and by the scheduled
 * GitHub Action (scripts/sync-linked-notes.mjs), so both import the same way.
 *
 * Each import reads the source at one exact commit, then:
 * - renames files / folders to clean URL slugs ("01. Scaling/Readme.md" →
 *   "01-scaling/index.md"), keeping number prefixes for sidebar order;
 * - marks every page `format: md` (plain Markdown + HTML, not MDX), titles it
 *   from its first heading, credits the source and links "Edit" to it;
 * - rewrites links: between imported notes → the new paths; images → the
 *   source's files pinned to that commit (nothing big is copied); anything
 *   else → the file on GitHub;
 * - records the link in linked-notes.json (source, commit, files written).
 */

export const MANIFEST = 'linked-notes.json';
/** Bump when the import output changes: links made by an older version are re-imported on the next sync. */
export const IMPORTER = 2;
/** Does this link need importing again (new source commit, or made by an older importer)? */
export const stale = (link, info) => info.sha !== link.sha || link.importer !== IMPORTER;
export const ROOT = 'docs/linked';
const MAX_FILES = 400;
const IMAGE = /\.(png|jpe?g|gif|svg|webp|avif|bmp|ico)$/i;
const MD = /\.(md|markdown|mdx)$/i;

/** owner/repo, repo URL, /tree/<branch>/<folder> or /blob/<branch>/<file>.md → { owner, repo, ref, path }. */
export function parseSource(input) {
  const s = String(input || '').trim().replace(/\.git$/, '').replace(/[?#].*$/, '');
  let m = /^(?:https?:\/\/)?(?:www\.)?github\.com\/([\w.-]+)\/([\w.-]+)(?:\/(tree|blob)\/([^/]+)(?:\/(.*))?)?\/?$/i.exec(s);
  if (m) return { owner: m[1], repo: m[2], ref: m[4] ? decodeURIComponent(m[4]) : '', path: m[5] ? decodeURIComponent(m[5]).replace(/\/+$/, '') : '' };
  m = /^([\w.-]+)\/([\w.-]+)$/.exec(s);
  if (m) return { owner: m[1], repo: m[2], ref: '', path: '' };
  return null;
}

/** "01. Scaling" → "01-scaling", "27.  Digital Wallet" → "27-digital-wallet". */
export function slugify(name) {
  return (
    String(name)
      .normalize('NFKD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9\s._-]/g, '')
      .trim()
      .replace(/[\s._]+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '') || 'notes'
  );
}

/** "01. Scaling" → "Scaling"; "back-of-the-envelope" → "Back of the envelope". */
export function labelOf(name) {
  const t = String(name).replace(MD, '').replace(/^\s*\d+[\s._-]*/, '').replace(/[-_]+/g, ' ').trim() || String(name);
  return t.charAt(0).toUpperCase() + t.slice(1);
}

const numberOf = (name) => {
  const m = /^\s*(\d+)/.exec(name);
  return m ? Number(m[1]) : null;
};

/** Minimal GitHub REST client (browser or Node 18+). */
export class Api {
  constructor(token) {
    this.token = token || '';
  }
  async req(path, { method = 'GET', body } = {}) {
    const r = await fetch(`https://api.github.com${path}`, {
      method,
      cache: 'no-store',
      headers: {
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        ...(this.token ? { Authorization: `Bearer ${this.token}` } : {}),
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!r.ok) {
      let msg = '';
      try {
        msg = (await r.json()).message || '';
      } catch {
        /* no body */
      }
      const e = new Error(
        r.status === 404 ? `Not found on GitHub (${path.split('?')[0]}) — is the repository public and the link right?` : r.status === 403 && /rate limit/i.test(msg) ? 'GitHub rate limit reached — try again later.' : msg || `GitHub error ${r.status}`
      );
      e.status = r.status;
      throw e;
    }
    return r.status === 204 ? null : r.json();
  }
}

const encPath = (p) => p.split('/').map(encodeURIComponent).join('/');
export const rawUrl = (s, sha, path) => `https://raw.githubusercontent.com/${s.owner}/${s.repo}/${sha}/${encPath(path)}`;
const blobUrl = (s, ref, path) => `https://github.com/${s.owner}/${s.repo}/blob/${encodeURIComponent(ref)}/${encPath(path)}`;

/** What's at a source: its commit, licence and Markdown files. */
export async function inspect(api, src) {
  const repo = await api.req(`/repos/${src.owner}/${src.repo}`);
  if (repo.private) throw new Error('That repository is private — only public repositories can be linked (One Notes is public).');
  const ref = src.ref || repo.default_branch;
  const commit = await api.req(`/repos/${src.owner}/${src.repo}/commits/${encodeURIComponent(ref)}`);
  const tree = await api.req(`/repos/${src.owner}/${src.repo}/git/trees/${commit.sha}?recursive=1`);
  const blobs = tree.tree.filter((e) => e.type === 'blob').map((e) => e.path);
  const base = src.path;
  const isFile = base && MD.test(base) && blobs.includes(base);
  const inScope = (p) => !base || p === base || p.startsWith(base + '/');
  const md = blobs.filter((p) => MD.test(p) && inScope(p) && !/(^|\/)(node_modules|\.github)\//.test(p));
  if (base && !isFile && !blobs.some((p) => p.startsWith(base + '/'))) throw new Error(`“${base}” isn't in ${src.owner}/${src.repo} (${ref}).`);
  if (!md.length) throw new Error('No Markdown (.md) files there.');
  return {
    owner: src.owner,
    repo: src.repo,
    path: base,
    isFile: !!isFile,
    ref,
    sha: commit.sha,
    date: commit.commit && commit.commit.committer ? commit.commit.committer.date : '',
    message: commit.commit ? String(commit.commit.message).split('\n')[0] : '',
    license: repo.license && repo.license.spdx_id && repo.license.spdx_id !== 'NOASSERTION' ? repo.license.spdx_id : repo.license ? 'unknown' : null,
    description: repo.description || '',
    stars: repo.stargazers_count || 0,
    blobs,
    md: md.slice(0, MAX_FILES),
    tooMany: md.length > MAX_FILES,
  };
}

const posix = {
  dirname: (p) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : ''),
  join: (...xs) => {
    const out = [];
    for (const part of xs.join('/').split('/')) {
      if (!part || part === '.') continue;
      if (part === '..') out.pop();
      else out.push(part);
    }
    return out.join('/');
  },
  relative: (fromDir, to) => {
    const a = fromDir ? fromDir.split('/') : [];
    const b = to.split('/');
    let i = 0;
    while (i < a.length && i < b.length - 1 && a[i] === b[i]) i++;
    const up = a.length - i;
    const rest = b.slice(i).join('/');
    return (up ? '../'.repeat(up) : './') + rest;
  },
};

/** Source path (relative to the linked folder) → target path under the link's folder. */
function mapPaths(info) {
  const map = new Map();
  const used = new Set();
  const base = info.isFile ? posix.dirname(info.path) : info.path;
  for (const p of info.md) {
    const rel = base ? p.slice(base.length + 1) : p;
    const parts = rel.split('/');
    const file = parts.pop();
    const dirs = parts.map(slugify);
    let name = /^(readme|index)\.(md|markdown|mdx)$/i.test(file) || (info.isFile && p === info.path) ? 'index' : slugify(file.replace(MD, ''));
    let target = [...dirs, `${name}.md`].join('/');
    for (let n = 2; used.has(target.toLowerCase()); n++) target = [...dirs, `${name}-${n}.md`].join('/');
    used.add(target.toLowerCase());
    map.set(p, target);
  }
  return { map, base };
}

/** Rewrites one note's links and adds the front matter. */
function transform(text, srcPath, targetRel, ctx) {
  const { info, map, link } = ctx;
  let body = String(text).replace(/^﻿/, '').replace(/\r\n?/g, '\n');
  // Drop the source's own front matter (its fields may not suit One Notes).
  body = body.replace(/^---\n[\s\S]*?\n---\n/, '');
  const fromDir = posix.dirname(srcPath);
  const targetDir = posix.dirname(targetRel);
  const folderIndex = new Map();
  for (const [p, t] of map) if (/\/index\.md$|^index\.md$/.test(t)) folderIndex.set(posix.dirname(p), t);

  const rewrite = (url, isImage, html = false) => {
    if (!url || /^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(url)) return url;
    const hashAt = url.indexOf('#');
    const hash = hashAt >= 0 ? url.slice(hashAt) : '';
    let p = hashAt >= 0 ? url.slice(0, hashAt) : url;
    p = p.replace(/\?.*$/, '');
    try {
      p = decodeURIComponent(p);
    } catch {
      /* keep as is */
    }
    const abs = p.startsWith('/') ? posix.join(p) : posix.join(fromDir, p);
    // Raw-HTML links aren't resolved by Docusaurus: send those to the source on GitHub.
    if (!isImage && !html && map.has(abs)) return posix.relative(targetDir, map.get(abs)) + hash;
    if (!isImage && !html && folderIndex.has(abs)) return posix.relative(targetDir, folderIndex.get(abs)) + hash;
    if (isImage || IMAGE.test(abs)) return rawUrl(info, info.sha, abs);
    return blobUrl(info, info.ref, abs) + hash;
  };

  // Outside fenced code blocks only.
  const parts = body.split(/(^(?:```|~~~)[^\n]*\n[\s\S]*?^(?:```|~~~)[ \t]*$)/m);
  body = parts
    .map((chunk, i) => {
      if (i % 2) return chunk;
      return chunk
        .split(/(`[^`\n]+`)/)
        .map((seg, j) => {
          if (j % 2) return seg;
          return seg
            .replace(/(!?)\[((?:[^\]\\]|\\.)*)\]\(\s*<([^>]+)>(\s+"[^"]*")?\s*\)/g, (m, bang, label, url, title) => `${bang}[${label}](<${rewrite(url, !!bang)}>${title || ''})`)
            .replace(/(!?)\[((?:[^\]\\]|\\.)*)\]\(\s*([^)\s<]+)(\s+"[^"]*")?\s*\)/g, (m, bang, label, url, title) => {
              const u = rewrite(url, !!bang);
              return `${bang}[${label}](${/\s/.test(u) ? `<${u}>` : u}${title || ''})`;
            })
            .replace(/^(\s{0,3}\[[^\]]+\]:\s*)(\S+)/gm, (m, lead, url) => lead + rewrite(url, IMAGE.test(url)))
            .replace(/(<img\b[^>]*?\bsrc\s*=\s*)(["'])([^"']+)\2/gi, (m, lead, q, url) => `${lead}${q}${rewrite(url, true)}${q}`)
            .replace(/(<a\b[^>]*?\bhref\s*=\s*)(["'])([^"']+)\2/gi, (m, lead, q, url) => `${lead}${q}${rewrite(url, false, true)}${q}`);
        })
        .join('');
    })
    .join('');

  const h1 = /^#\s+(.+?)\s*#*\s*$/m.exec(body);
  const fileName = srcPath.split('/').pop();
  const fallback = /^(readme|index)\./i.test(fileName) ? (posix.dirname(srcPath) ? labelOf(posix.dirname(srcPath).split('/').pop()) : link.title) : labelOf(fileName);
  const title = (h1 ? h1[1].replace(/[*_`]/g, '').trim() : '') || fallback;
  const position = numberOf(/^(readme|index)\./i.test(fileName) ? posix.dirname(srcPath).split('/').pop() || '' : fileName);
  const fm = [
    '---',
    `title: ${JSON.stringify(title)}`,
    // Plain Markdown (+ HTML), not MDX: Docusaurus reads this from `mdx.format`.
    'mdx:',
    '  format: md',
    `custom_edit_url: ${blobUrl(info, info.ref, srcPath)}`,
    ...(position != null && !/\/index\.md$|^index\.md$/.test(targetRel) ? [`sidebar_position: ${position}`] : []),
    '---',
    '',
    `> 🔗 Linked from [${info.owner}/${info.repo}](https://github.com/${info.owner}/${info.repo}/blob/${info.sha}/${encPath(srcPath)}) at commit \`${info.sha.slice(0, 7)}\`${info.license ? ` · licence: ${info.license}` : ''}. Changes come from there — edit the source, not this copy.`,
    '',
    '',
  ];
  return fm.join('\n') + body.replace(/^\n+/, '') + (body.endsWith('\n') ? '' : '\n');
}

/**
 * Builds the commit for a link: { changes, files, entry }. `fetchText(url)`
 * reads raw file text; `prev` is the link's previous manifest entry (its
 * old files that no longer exist are deleted).
 */
export async function buildLink(info, link, fetchText, prev) {
  const { map, base } = mapPaths(info);
  const ctx = { info, map, link };
  const folder = `${ROOT}/${link.slug}`;
  const changes = [];
  const files = [];
  const texts = await Promise.all(info.md.map((p) => fetchText(rawUrl(info, info.sha, p))));
  info.md.forEach((p, i) => {
    const rel = map.get(p);
    changes.push({ path: `${folder}/${rel}`, text: transform(texts[i], p, rel, ctx) });
    files.push(`${folder}/${rel}`);
  });
  // Sidebar labels / order for every folder.
  const dirs = new Map();
  for (const p of info.md) {
    const relSrc = base ? p.slice(base.length + 1) : p;
    const srcDirs = relSrc.split('/').slice(0, -1);
    for (let i = 1; i <= srcDirs.length; i++) {
      const key = srcDirs.slice(0, i).map(slugify).join('/');
      if (!dirs.has(key)) dirs.set(key, srcDirs[i - 1]);
    }
  }
  const cat = (label, position, extra = {}) => JSON.stringify({ label, ...(position != null ? { position } : {}), collapsed: true, ...extra }, null, 2) + '\n';
  changes.push({ path: `${folder}/_category_.json`, text: cat(link.title, link.position ?? null) });
  files.push(`${folder}/_category_.json`);
  for (const [key, name] of dirs) {
    changes.push({ path: `${folder}/${key}/_category_.json`, text: cat(labelOf(name), numberOf(name)) });
    files.push(`${folder}/${key}/_category_.json`);
  }
  changes.push({ path: `${ROOT}/_category_.json`, text: cat('Linked notes', 900) });
  // Files from the previous sync that are gone now.
  const keep = new Set(files);
  for (const old of (prev && prev.files) || []) if (!keep.has(old)) changes.push({ path: old, delete: true });
  const entry = {
    slug: link.slug,
    title: link.title,
    owner: info.owner,
    repo: info.repo,
    ref: link.ref || '',
    path: info.path,
    auto: link.auto !== false,
    sha: info.sha,
    importer: IMPORTER,
    syncedAt: new Date().toISOString(),
    license: info.license,
    files,
  };
  return { changes, files, entry };
}

/** The manifest's text with one entry added / replaced / removed. */
export function withEntry(manifestText, entry, removeSlug) {
  let m;
  try {
    m = JSON.parse(manifestText || '{}');
  } catch {
    m = {};
  }
  const links = Array.isArray(m.links) ? m.links : [];
  const next = links.filter((l) => l.slug !== (entry ? entry.slug : removeSlug));
  if (entry) next.push(entry);
  next.sort((a, b) => a.title.localeCompare(b.title));
  return JSON.stringify({ $comment: 'Linked notes — managed by the One Notes editor and .github/workflows/sync-linked-notes.yml', links: next }, null, 2) + '\n';
}

export const readLinks = (manifestText) => {
  try {
    const m = JSON.parse(manifestText || '{}');
    return Array.isArray(m.links) ? m.links : [];
  } catch {
    return [];
  }
};
