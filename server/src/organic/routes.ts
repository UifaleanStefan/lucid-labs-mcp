/** The two doors next to /mcp: download links (/m/…) and the worker on the second server (/organic/worker/…). */
import fs from 'node:fs';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import type { Express, Request, Response } from 'express';
import { appQuery, roQuery } from '../db.js';
import { audit } from '../tools/registry.js';
import { checkLink, freeGb, linkFor, okKey, RESULTS_DIR, sendFile, workerOk } from './store.js';

const MIN_FREE_GB = 200;   // of the box's disk, for finished posts (they live 7 days)

/** How many paid films are waiting for a machine: posts wait while customers wait. */
async function customersWaiting(): Promise<string | null> {
  try {
    const a = await roQuery('santa', `SELECT count(*)::int n FROM "AiFilmOrder" WHERE status IN ('paid','making') AND NOT test AND "paidAt" IS NOT NULL`);
    return a.rows[0].n >= 4 ? `${a.rows[0].n} paid films are being made` : null;
  } catch { return 'order state unknown'; }
}

/** One post at a time, both servers together. */
let handingOut = false;

export function organicRoutes(app: Express): void {
  app.get(/^\/m\/([a-z0-9]{5,9})\/([A-Za-z0-9-]{1,24})\/([A-Za-z0-9_-]{32})\/(.+)$/, async (req: Request, res: Response) => {
    const p = req.params as unknown as string[];
    const [exp, who, sig, key] = [p[0], p[1], p[2], p[3]];
    const c = checkLink(exp, who, sig, key);
    if (c !== 'ok') { res.status(c === 'ended' ? 410 : 404).type('text/plain').send(c === 'ended' ? 'This link has ended. Ask Claude for a new one.' : 'Not found.'); return; }
    if (req.method === 'GET' && !req.headers.range) await audit(who, 'download', { key }, true, 1, 0, undefined, String(req.ip || '?'));
    await sendFile(req, res, key, parseInt(exp, 36) - Date.now() / 1000);
  });

  app.post('/organic/worker/next', async (req, res) => {
    if (!workerOk(req)) { res.status(404).end(); return; }
    // a job whose worker died goes back after 60 minutes, at most three tries (it may stand still for a while on a busy day)
    await appQuery(`UPDATE organic_jobs SET state = CASE WHEN tries >= 3 THEN 'failed' ELSE 'waiting' END, note = CASE WHEN tries >= 3 THEN 'the server stopped three times on this post' ELSE '' END WHERE state='running' AND started_at < now() - interval '60 minutes'`);
    if (freeGb(RESULTS_DIR) < MIN_FREE_GB) { res.json({ wait: 'disk' }); return; }
    // the second server makes paid films: there posts wait for them. The main server may build one post also on a busy day.
    const w = (req.body as { where?: string })?.where === 'main' ? null : await customersWaiting(); if (w) { await appQuery(`UPDATE organic_jobs SET note=$1 WHERE state='waiting'`, [`customers first: ${w}`]); res.json({ wait: w }); return; }
    if (handingOut) { res.json({ wait: 'one at a time' }); return; }
    handingOut = true;
    try {
    const r = await appQuery(`UPDATE organic_jobs SET state='running', started_at=now(), tries=tries+1, note='' WHERE id = (SELECT id FROM organic_jobs WHERE state='waiting' AND NOT EXISTS (SELECT 1 FROM organic_jobs WHERE state='running') ORDER BY at LIMIT 1 FOR UPDATE SKIP LOCKED) RETURNING id, spec`);
    const j = r.rows[0]; if (!j) { res.json({ job: null }); return; }
    const src = (k: string) => linkFor(k, 'worker', 3600).url;
    res.json({ job: j.id, spec: { ...j.spec, parts: j.spec.parts.map((x: any) => ({ ...x, url: src(x.key) })), ...(j.spec.music ? { music_url: src(j.spec.music) } : {}) } });
    } finally { handingOut = false; }
  });
  app.post('/organic/worker/file/:job/:name', async (req, res) => {
    if (!workerOk(req)) { res.status(404).end(); return; }
    const { job, name } = req.params as Record<string, string>;
    if (!/^post-[a-f0-9]{10}$/.test(job) || !/^[a-z0-9_-]{1,60}\.(mp4|jpg|png|zip)$/.test(name) || !okKey(name)) { res.status(400).end(); return; }
    if (Number(req.headers['content-length'] || 0) > 400e6 || freeGb(RESULTS_DIR) < MIN_FREE_GB) { res.status(413).end(); return; }
    const dir = path.join(RESULTS_DIR, job); fs.mkdirSync(dir, { recursive: true });
    const tmp = path.join(dir, `.${name}.part`);
    try { await pipeline(req, fs.createWriteStream(tmp)); fs.renameSync(tmp, path.join(dir, name)); res.json({ ok: true }); } catch (e) { fs.rmSync(tmp, { force: true }); res.status(500).json({ error: (e as Error).message }); }
  });
  app.post('/organic/worker/done/:job', async (req, res) => {
    if (!workerOk(req)) { res.status(404).end(); return; }
    const b = req.body as { ok: boolean; files?: string[]; note?: string }, job = String(req.params.job);
    const files = (b.files || []).filter((f) => /^[a-z0-9_-]{1,60}\.(mp4|jpg|png|zip)$/.test(f)).map((f) => `made/${job}/${f}`);
    await appQuery(`UPDATE organic_jobs SET state=$2, files=$3, note=$4, done_at=now() WHERE id=$1 AND state='running'`, [job, b.ok ? 'ready' : 'failed', JSON.stringify(files), String(b.note || '').slice(0, 400)]);
    res.json({ ok: true });
  });

  // results live 7 days
  const clean = () => { try { for (const d of fs.readdirSync(RESULTS_DIR)) { const f = path.join(RESULTS_DIR, d); if (/^post-[a-f0-9]{10}$/.test(d) && Date.now() - fs.statSync(f).mtimeMs > 7 * 864e5) fs.rmSync(f, { recursive: true, force: true }); } } catch { /* no results folder yet */ } };
  clean(); setInterval(clean, 6 * 3600e3).unref();
}
