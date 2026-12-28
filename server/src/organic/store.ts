/**
 * Where the posting material lives, and the links people download it with.
 *
 * Everything else in the server talks to `store` only by KEY ("files/film-ro-life_9x16.mp4"). The big files lie on our Cloudflare R2
 * (r2.ts); the picture strips, finished posts (7 days) and family clips lie on the box's disk. No tool knows the difference.
 *
 * Links are ours: signed with ORGANIC_LINK_SECRET (box env, never printed), bound to one key + one person, and they end by themselves.
 */
import { createHmac, timingSafeEqual } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Request, Response } from 'express';
import { env } from '../config.js';
import { r2Size, r2Url } from './r2.js';

const SECRET = () => env('ORGANIC_LINK_SECRET');
export const PUBLIC_BASE = env('MCP_PUBLIC_BASE', 'https://mcp.159.195.252.107.nip.io').replace(/\/+$/, '');

export interface Store {
  /** size in bytes, or null when the file is not there */
  size(key: string): number | null;
  open(key: string, from: number, to: number): NodeJS.ReadableStream;
  read(key: string): Buffer;
}

/** keys are written by us, but a key also comes back inside a link: letters, digits, _ - . / only, never «..» */
export const okKey = (k: string) => /^[A-Za-z0-9_][A-Za-z0-9_.\-/]*$/.test(k) && !k.includes('..') && !k.includes('//');

class DiskStore implements Store {
  constructor(private roots: Record<string, string>) {}
  private file(key: string): string {
    if (!okKey(key)) throw new Error('bad file key');
    const top = key.split('/')[0];
    const root = this.roots[top] ?? this.roots['*'];
    return path.join(root, this.roots[top] ? key.slice(top.length + 1) : key);
  }
  size(key: string) { const r = okKey(key) ? r2Size(key) : null; if (r !== null) return r; try { const s = fs.statSync(this.file(key)); return s.isFile() ? s.size : null; } catch { return null; } }
  open(key: string, from: number, to: number) { return fs.createReadStream(this.file(key), { start: from, end: to, highWaterMark: 256 * 1024 }); }
  read(key: string) { return fs.readFileSync(this.file(key)); }
}
export const MEDIA_DIR = env('ORGANIC_MEDIA_DIR', '/media');
export const RESULTS_DIR = env('ORGANIC_RESULTS_DIR', '/results');
export const store: Store = new DiskStore({ '*': MEDIA_DIR, made: RESULTS_DIR });

const mac = (s: string) => createHmac('sha256', SECRET()).update(s).digest('base64url').slice(0, 32);
const same = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };

/** a link to one file: /m/<ends, base36>/<person>/<signature>/<key> */
export function linkFor(key: string, person: string, ttlSec: number): { url: string; ends: string } {
  if (!SECRET()) throw new Error('download links are not configured on the server');
  const exp = Math.floor(Date.now() / 1000) + ttlSec;
  const who = person.replace(/[^a-z0-9-]/gi, '').slice(0, 24) || 'x';
  return { url: `${PUBLIC_BASE}/m/${exp.toString(36)}/${who}/${mac(`${exp}|${who}|${key}`)}/${key}`, ends: new Date(exp * 1000).toISOString() };
}
export function checkLink(exp36: string, who: string, sig: string, key: string): 'ok' | 'ended' | 'bad' {
  if (!SECRET() || !okKey(key)) return 'bad';
  const exp = parseInt(exp36, 36);
  if (!Number.isFinite(exp) || !same(sig, mac(`${exp}|${who}|${key}`))) return 'bad';
  return exp * 1000 < Date.now() ? 'ended' : 'ok';
}

/** The worker on the second server signs its requests with the same secret; a signature is good for two minutes and one use. */
const used = new Map<string, number>();
export function workerOk(req: Request): boolean {
  const ts = String(req.headers['x-ts'] || ''), nonce = String(req.headers['x-nonce'] || ''), sig = String(req.headers['x-sig'] || '');
  const now = Date.now();
  for (const [k, t] of used) if (now - t > 300_000) used.delete(k);
  if (!SECRET() || !/^\d{13}$/.test(ts) || Math.abs(now - Number(ts)) > 120_000 || !/^[a-f0-9]{16,64}$/.test(nonce) || used.has(nonce)) return false;
  if (!same(sig, mac(`worker|${req.method}|${req.path}|${ts}|${nonce}`))) return false;
  used.set(nonce, now);
  return true;
}

const TYPES: Record<string, string> = { mp4: 'video/mp4', jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', mp3: 'audio/mpeg', mov: 'video/quicktime', zip: 'application/zip', ttf: 'font/ttf', svg: 'image/svg+xml' };

// Downloads must never be felt by the customers' sites on the same box: 5 MB/s for one download, 12 MB/s for all together, 6 at once.
const ONE = 5 * 1024 * 1024, ALL_ = 12 * 1024 * 1024, MAX_OPEN = 6;
let open = 0, winAt = 0, winBytes = 0;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function sendFile(req: Request, res: Response, key: string, leftSec = 3600): Promise<void> {
  const size = store.size(key);
  if (size === null) { res.status(404).type('text/plain').send('This file is not here any more. Ask Claude to search again.'); return; }
  const name = key.split('/').pop() as string, type = TYPES[name.split('.').pop() || ''] || 'application/octet-stream';
  const how = `${req.query.view === '1' ? 'inline' : 'attachment'}; filename="${name}"`;
  if (req.method !== 'HEAD' && r2Size(key) !== null) {
    // never longer than our own link: at most one hour, less when the link ends sooner
    res.set({ 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, nofollow', 'Referrer-Policy': 'no-referrer' })
      .redirect(302, r2Url(key, Math.min(3600, leftSec), { 'cache-control': 'private, no-store', 'content-disposition': how, 'content-type': type }));
    return;
  }
  if (open >= MAX_OPEN && req.method !== 'HEAD') { res.status(503).set('Retry-After', '20').type('text/plain').send('Many downloads are running. Try again in 20 seconds.'); return; }
  let from = 0, to = size - 1, code = 200;
  const m = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range || ''));
  if (m && (m[1] || m[2])) {
    if (m[1]) { from = Number(m[1]); if (m[2]) to = Math.min(Number(m[2]), size - 1); } else from = Math.max(0, size - Number(m[2]));
    if (from > to || from >= size) { res.status(416).set('Content-Range', `bytes */${size}`).end(); return; }
    code = 206;
  }
  res.status(code).set({
    'Content-Type': type, 'Content-Length': String(to - from + 1), 'Accept-Ranges': 'bytes',
    'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, nofollow', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
    'Content-Disposition': how, ...(code === 206 ? { 'Content-Range': `bytes ${from}-${to}/${size}` } : {}),
  });
  if (req.method === 'HEAD') { res.end(); return; }
  open++;
  const t0 = Date.now(); let sent = 0;
  try {
    for await (const chunk of store.open(key, from, to)) {
      if (res.destroyed) break;
      const b = chunk as Buffer;
      const now = Date.now(); if (now - winAt > 1000) { winAt = now; winBytes = 0; }
      sent += b.length; winBytes += b.length;
      if (!res.write(b)) await new Promise<void>((r) => { const f = () => { res.off('drain', f); res.off('close', f); r(); }; res.once('drain', f); res.once('close', f); });
      const ahead = (sent / ONE) * 1000 - (Date.now() - t0);
      if (ahead > 20) await sleep(Math.min(ahead, 1000));
      if (winBytes > ALL_) await sleep(Math.max(0, 1000 - (Date.now() - winAt)));
    }
    res.end();
  } catch (e) { console.error('[m]', (e as Error).message); res.destroy(); } finally { open--; }
}

/** free space of the disk the material is on, in GB */
export function freeGb(dir = MEDIA_DIR): number { const s = fs.statfsSync(dir); return (s.bavail * s.bsize) / 1e9; }
