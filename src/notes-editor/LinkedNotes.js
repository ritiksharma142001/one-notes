/**
 * "Linked notes" in the editor: link Markdown from any public GitHub repo
 * (whole repo, a folder or one file) — it's copied into docs/linked/<name>/
 * in one commit — then sync it on demand or automatically every hour
 * (.github/workflows/sync-linked-notes.yml). Logic: ./linked.mjs.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { BRANCH, OWNER, REPO, REPO_URL } from './github';
import { Api, MANIFEST, ROOT, buildLink, inspect, parseSource, readLinks, slugify, stale, withEntry } from './linked.mjs';
import s from './editor.module.css';

const SITE = `https://${OWNER}.github.io/${REPO}/`;
const SLUG_OK = /^[a-z0-9][a-z0-9-]*$/;
const fetchText = async (url) => {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`Couldn't read ${url.split('/').slice(-1)[0]} (${r.status})`);
  return r.text();
};
const ago = (iso) => {
  if (!iso) return '';
  const m = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (m < 2) return 'just now';
  if (m < 60) return `${m} min ago`;
  if (m < 48 * 60) return `${Math.round(m / 60)} h ago`;
  return new Date(iso).toLocaleDateString();
};

export default function LinkedNotes({ Modal, token, gh, canPush, onClose, onCommitted, flash }) {
  const [manifest, setManifest] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState('');
  const [url, setUrl] = useState('');
  const [found, setFound] = useState(null);
  const [title, setTitle] = useState('');
  const [slug, setSlug] = useState('');
  const [auto, setAuto] = useState(true);
  const [okLicence, setOkLicence] = useState(false);
  const api = new Api(token);

  const load = useCallback(async () => {
    try {
      const f = await gh.req(`/repos/${OWNER}/${REPO}/contents/${MANIFEST}?ref=${BRANCH}`);
      setManifest(new TextDecoder().decode(Uint8Array.from(atob(f.content.replace(/\n/g, '')), (c) => c.charCodeAt(0))));
    } catch (e) {
      if (e.status === 404) setManifest('');
      else setErr(e.message);
    }
  }, [gh]);
  useEffect(() => {
    load();
  }, [load]);
  const links = readLinks(manifest);

  const commit = async (changes, message, nextManifest) => {
    const sha = await gh.commit([...changes, { path: MANIFEST, text: nextManifest }], message);
    setManifest(nextManifest);
    onCommitted(sha);
    return sha;
  };

  const check = async () => {
    setErr('');
    setFound(null);
    const src = parseSource(url);
    if (!src) return setErr('Paste a GitHub link: a repo, a folder (…/tree/branch/folder) or a file (…/blob/branch/file.md).');
    setBusy('Reading the repository…');
    try {
      const info = await inspect(api, src);
      setFound({ ...info, src });
      const base = info.path ? info.path.split('/').pop().replace(/\.(md|markdown|mdx)$/i, '') : info.repo;
      let sl = slugify(base);
      const taken = new Set(links.map((l) => l.slug));
      for (let n = 2; taken.has(sl); n++) sl = `${slugify(base)}-${n}`;
      setSlug(sl);
      setTitle(info.path ? `${base} (${info.owner}/${info.repo})` : `${info.repo} (${info.owner})`);
      setOkLicence(false);
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy('');
    }
  };

  const add = async () => {
    if (!found || !SLUG_OK.test(slug) || !title.trim()) return;
    if (links.some((l) => l.slug === slug)) return setErr('A link already uses that folder name.');
    setBusy(`Copying ${found.md.length} notes…`);
    setErr('');
    try {
      const link = { slug, title: title.trim(), ref: found.src.ref, auto };
      const built = await buildLink(found, link, fetchText, null);
      await commit(built.changes, `Link notes: ${link.title} (${found.owner}/${found.repo}@${found.sha.slice(0, 7)})`, withEntry(manifest, built.entry));
      flash(`Linked ${built.files.filter((f) => f.endsWith('.md')).length} notes — the site rebuilds in a minute or two`);
      setFound(null);
      setUrl('');
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy('');
    }
  };

  const sync = async (link, force = false) => {
    setBusy(`Checking ${link.title}…`);
    setErr('');
    try {
      const info = await inspect(api, { owner: link.owner, repo: link.repo, ref: link.ref, path: link.path });
      if (!stale(link, info) && !force) {
        flash(`${link.title} is up to date`);
        return;
      }
      setBusy(`Updating ${link.title}…`);
      const built = await buildLink(info, link, fetchText, link);
      await commit(built.changes, `Sync linked notes: ${link.title} → ${info.sha.slice(0, 7)} (“${info.message}”)`, withEntry(manifest, built.entry));
      flash(`${link.title} updated to ${info.sha.slice(0, 7)}`);
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy('');
    }
  };

  const setAutoFor = async (link, on) => {
    setBusy('Saving…');
    try {
      await commit([], `Linked notes: auto-sync ${on ? 'on' : 'off'} for ${link.title}`, withEntry(manifest, { ...link, auto: on }));
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy('');
    }
  };

  const unlink = async (link) => {
    if (!window.confirm(`Remove “${link.title}” and its ${link.files.length} files from One Notes? The source repository isn't touched.`)) return;
    setBusy('Removing…');
    try {
      await commit(
        (link.files || []).map((path) => ({ path, delete: true })),
        `Unlink notes: ${link.title}`,
        withEntry(manifest, null, link.slug),
      );
      flash(`Removed ${link.title}`);
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy('');
    }
  };

  const noLicence = found && (!found.license || found.license === 'unknown');
  return (
    <Modal title="Linked notes" onClose={onClose} wide>
      <p className={s.muted}>
        Bring Markdown notes from any public GitHub repository into One Notes — a whole repo, one folder or a single file. They're copied into{' '}
        <code>{ROOT}/</code> in one commit (pictures stay on the source, pinned to that version). <b>Sync</b> pulls the owner's latest changes; with auto-sync on, a
        scheduled job checks every hour and republishes the site when something changed.
      </p>
      {!canPush && <p className={s.warn}>Only the site owner can link or sync notes.</p>}

      {links.length > 0 && (
        <ul className={s.linkedList}>
          {links.map((l) => {
            const home = (l.files || []).includes(`${ROOT}/${l.slug}/index.md`) ? `${SITE}linked/${l.slug}/` : null;
            return (
              <li key={l.slug}>
                <div>
                  <b>{l.title}</b>
                  <span className={s.muted}>
                    {' '}
                    ·{' '}
                    <a href={`https://github.com/${l.owner}/${l.repo}${l.path ? `/tree/${l.ref || 'HEAD'}/${l.path}` : ''}`} target="_blank" rel="noreferrer">
                      {l.owner}/{l.repo}
                      {l.path ? `/${l.path}` : ''}
                    </a>{' '}
                    · {(l.files || []).filter((f) => f.endsWith('.md')).length} notes · synced{' '}
                    <a href={`https://github.com/${l.owner}/${l.repo}/commit/${l.sha}`} target="_blank" rel="noreferrer">
                      <code>{String(l.sha).slice(0, 7)}</code>
                    </a>{' '}
                    {ago(l.syncedAt)}
                    {!l.license && ' · no licence'}
                  </span>
                </div>
                <div className={s.linkedActions}>
                  <label className={s.check}>
                    <input type="checkbox" checked={l.auto !== false} disabled={!canPush || !!busy} onChange={(e) => setAutoFor(l, e.target.checked)} /> auto-sync
                  </label>
                  <button type="button" className="button button--secondary button--sm" disabled={!canPush || !!busy} onClick={() => sync(l)}>
                    Sync now
                  </button>
                  {home && (
                    <a className="button button--link button--sm" href={home} target="_blank" rel="noreferrer">
                      Open ↗
                    </a>
                  )}
                  <button type="button" className={`button button--link button--sm ${s.danger}`} disabled={!canPush || !!busy} onClick={() => unlink(l)}>
                    Unlink
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {manifest === null && !err && <p className={s.muted}>Loading…</p>}

      <h4>Link new notes</h4>
      <div className={s.row}>
        <input
          className={s.input}
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && check()}
          placeholder="https://github.com/owner/repo  ·  …/tree/main/folder  ·  …/blob/main/note.md"
          aria-label="GitHub link"
          disabled={!canPush}
        />
        <button type="button" className="button button--secondary" onClick={check} disabled={!canPush || !url.trim() || !!busy}>
          Check
        </button>
      </div>

      {found && (
        <div className={s.linkedFound}>
          <p>
            <b>
              {found.owner}/{found.repo}
              {found.path ? `/${found.path}` : ''}
            </b>{' '}
            · branch <code>{found.ref}</code> · latest commit <code>{found.sha.slice(0, 7)}</code> “{found.message}” · <b>{found.md.length}</b> Markdown file
            {found.md.length === 1 ? '' : 's'}
            {found.tooMany ? ' (first 400 only)' : ''}
          </p>
          <details>
            <summary className={s.muted}>Files</summary>
            <ul className={s.fileList}>
              {found.md.map((p) => (
                <li key={p}>
                  <code>{p}</code>
                </li>
              ))}
            </ul>
          </details>
          {noLicence ? (
            <label className={`${s.warn} ${s.check}`}>
              <input type="checkbox" checked={okLicence} onChange={(e) => setOkLicence(e.target.checked)} />
              <span>
                This repository has <b>no licence</b>, so its author keeps all rights. Copying it to your public site needs their permission. I have permission (or it's
                otherwise fine to republish).
              </span>
            </label>
          ) : (
            <p className={s.muted}>Licence: {found.license}. Keep the credit line each page gets.</p>
          )}
          <div className={s.row}>
            <label className={s.field}>
              Sidebar title
              <input className={s.input} value={title} onChange={(e) => setTitle(e.target.value)} />
            </label>
            <label className={s.field}>
              Folder (<code>{ROOT}/…</code>)
              <input className={s.input} value={slug} onChange={(e) => setSlug(e.target.value.toLowerCase())} />
            </label>
          </div>
          {!SLUG_OK.test(slug) && <p className={s.warn}>Folder: lowercase letters, numbers and dashes.</p>}
          <label className={s.check}>
            <input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} /> Keep it in sync automatically (checked every hour)
          </label>
          <div className={s.row}>
            <button type="button" className="button button--primary" disabled={!!busy || (noLicence && !okLicence) || !SLUG_OK.test(slug) || !title.trim()} onClick={add}>
              Link &amp; commit
            </button>
            <button type="button" className="button button--link" onClick={() => setFound(null)}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {busy && <p className={s.muted}>{busy}</p>}
      {err && <p className={s.warn}>{err}</p>}
      <p className={s.muted}>
        Automatic sync runs in <a href={`${REPO_URL}/actions/workflows/sync-linked-notes.yml`} target="_blank" rel="noreferrer">Sync linked notes</a> (you can also run it
        there by hand).
      </p>
    </Modal>
  );
}
