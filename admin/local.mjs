/** Addresses of our own machines are settings, not code: environment first, then the file local.env in this folder's parent (never in Git;
 *  local.env.example shows the names). */
import fs from 'node:fs';
let file = '';
try { file = fs.readFileSync(new URL('../local.env', import.meta.url), 'utf8'); } catch { /* no file: environment only */ }
export function setting(name, fallback) {
  const v = process.env[name] || new RegExp(`^${name}=(.*)$`, 'm').exec(file)?.[1]?.trim() || fallback;
  if (v === undefined) throw new Error(`${name} is not set: copy local.env.example to local.env and fill it in`);
  return v;
}
