/**
 * The posting files on our Cloudflare R2. A download link stays OUR link (/m/…, signed, bound to one person, logged); only at the
 * moment somebody opens it the server sends the browser on to a short R2 address that ends by itself.
 * r2.json (written by deploy/r2.py only after a copy was read back and proven equal) lists what lies there: { key: [bytes, sha256] }.
 * Family clips are never in it: they stay on our own disk, so a withdrawn yes ends the link at once.
 */
import { createHash, createHmac } from 'node:crypto';
import fs from 'node:fs';
import { env } from '../config.js';
import { ORG_DIR } from './catalog.js';

const cfg = () => ({ end: env('MEDIA_R2_ENDPOINT').replace(/\/+$/, ''), bucket: env('MEDIA_R2_BUCKET'), id: env('MEDIA_R2_ACCESS_KEY_ID'), secret: env('MEDIA_R2_SECRET_ACCESS_KEY') });
let cache: { at: number; files: Record<string, [number, string]> } = { at: 0, files: {} };
/** bytes of a file that lies on R2, or null (also when R2 is not set up or switched off with MEDIA_R2_OFF=1) */
export function r2Size(key: string): number | null {
  const c = cfg(); if (!c.end || !c.bucket || !c.id || !c.secret || env('MEDIA_R2_OFF') === '1' || key.startsWith('clips/')) return null;
  const f = `${ORG_DIR}/r2.json`;
  try { const m = fs.statSync(f).mtimeMs; if (m !== cache.at) cache = { at: m, files: JSON.parse(fs.readFileSync(f, 'utf8')) }; } catch { if (!cache.at) return null; }
  return Object.hasOwn(cache.files, key) ? cache.files[key][0] : null;
}

const enc = (s: string) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase());
/** a GET address for one file (AWS signature version 4 in the query), good for ttlSec seconds */
export function r2Url(key: string, ttlSec: number, headers: Record<string, string> = {}, now = new Date()): string {
  const c = cfg(), u = new URL(c.end), ts = now.toISOString().replace(/[-:]|\.\d{3}/g, ''), day = ts.slice(0, 8), scope = `${day}/auto/s3/aws4_request`;
  const path = `/${enc(c.bucket)}/${key.split('/').map(enc).join('/')}`;
  const q: Record<string, string> = { 'X-Amz-Algorithm': 'AWS4-HMAC-SHA256', 'X-Amz-Credential': `${c.id}/${scope}`, 'X-Amz-Date': ts, 'X-Amz-Expires': String(Math.max(1, Math.floor(ttlSec))), 'X-Amz-SignedHeaders': 'host' };
  for (const [k, v] of Object.entries(headers)) q[`response-${k}`] = v;
  const qs = Object.keys(q).sort().map((k) => `${enc(k)}=${enc(q[k])}`).join('&');
  const canon = ['GET', path, qs, `host:${u.host}\n`, 'host', 'UNSIGNED-PAYLOAD'].join('\n');
  const text = ['AWS4-HMAC-SHA256', ts, scope, createHash('sha256').update(canon).digest('hex')].join('\n');
  let k: Buffer | string = `AWS4${c.secret}`; for (const p of [day, 'auto', 's3', 'aws4_request']) k = createHmac('sha256', k).update(p).digest();
  return `${u.origin}${path}?${qs}&X-Amz-Signature=${createHmac('sha256', k).update(text).digest('hex')}`;
}
