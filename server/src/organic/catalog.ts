/** The catalogue of posting material: one JSON file written by admin/organic (cards), re-read when it changes. */
import fs from 'node:fs';
import { env } from '../config.js';

export const ORG_DIR = env('ORGANIC_DIR', '/data/organic');
export interface Fmt { shape: string; w: number; h: number; sec?: number; mb: number; key: string; small?: string; smallMb?: number }
export interface Item {
  id: string; kind: string; product: string; title: string; shows: string; langs: string[]; tags: string[];
  text: 'none' | 'some' | 'full';           // words written on the picture
  spoken?: { lang: string; text: string };   // what the voice says
  music?: string; people: string; source: string; licence: string; ai: boolean;
  season: 'any' | 'christmas' | 'newyear'; until?: string;
  may: 'yes' | 'only' | 'no'; condition?: string; approved: boolean; sale?: string[]; ending?: boolean;   // sale: a hero story that is open, in these countries only
  formats: Fmt[]; strip?: string; scenes?: [number, number][]; added: string;
}
let cache: { at: number; items: Item[] } = { at: 0, items: [] };
export function items(): Item[] {
  const f = `${ORG_DIR}/catalog.json`;
  try { const m = fs.statSync(f).mtimeMs; if (m !== cache.at) cache = { at: m, items: JSON.parse(fs.readFileSync(f, 'utf8')) as Item[] }; } catch (e) { if (!cache.at) console.error('[organic] no catalogue:', (e as Error).message); }
  return cache.items;
}
/** What this person may see. A card nobody approved is shown to the owner key only; «no» is never listed. */
export const visible = (person: string) => items().filter((i) => i.may !== 'no' && (i.approved || person === 'owner'));
export function item(id: string, person: string): Item {
  const i = visible(person).find((x) => x.id === id);
  if (!i) throw new Error(`no such material: "${id}". Use the id exactly as media_search gives it.`);
  return i;
}
export const jsonFile = <T>(name: string, d: T): T => { try { return JSON.parse(fs.readFileSync(`${ORG_DIR}/${name}`, 'utf8')) as T; } catch { return d; } };
/** The colleagues see these tools only once main has opened them (file OPEN next to the catalogue). */
export const isOpen = (person: string) => person === 'owner' || fs.existsSync(`${ORG_DIR}/OPEN`);

export const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/đ/g, 'd').replace(/ł/g, 'l');
/** out of season today? (Romanian day) */
export function seasonNote(i: Pick<Item, 'season' | 'until'>): string | null {
  const d = new Date(Date.now() + 2 * 3600e3).toISOString().slice(0, 10), md = d.slice(5);
  if (i.until && d > i.until) return `was usable until ${i.until}`;
  if (i.season === 'christmas' && !(md >= '11-01' || md <= '01-04')) return 'Christmas material: next use from 1 November';
  if (i.season === 'newyear' && !(md >= '12-20' || md <= '01-10')) return 'New Year material: next use from 20 December';
  return null;
}
