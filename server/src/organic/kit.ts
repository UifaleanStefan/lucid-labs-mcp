/** Live facts for a post: prices and words are read from OUR OWN LIVE PAGES when asked (10 minutes memory), never from a copy. */
import { fold, jsonFile } from './catalog.js';

export interface Market { lang: string; country: string; name: string; film?: boolean; kids?: boolean; song?: { shop: string; domain: string } }
const S = (shop: string, domain: string) => ({ shop, domain });
export const MARKETS: Market[] = [
  { lang: 'ro', country: 'RO', name: 'Romania', film: true, kids: true, song: S('Melodia Cadou', 'melodia-cadou.ro') },
  { lang: 'it', country: 'IT', name: 'Italy', film: true, kids: true, song: S('Melodia Regalo', 'melodia-regalo.it') },
  { lang: 'fr', country: 'FR', name: 'France', kids: true, song: S('Mélodie Cadeau', 'melodie-cadeau.fr') },
  { lang: 'es', country: 'ES', name: 'Spain', kids: true, song: S('Canción Regalo', 'cancion-regalo.es') },
  { lang: 'en', country: 'GB', name: 'United Kingdom and Ireland', film: true, kids: true, song: S('Gift Melody', 'gift-melody.com') },
  { lang: 'de', country: 'DE', name: 'Germany', film: true, kids: true, song: S('Melodie Geschenk', 'melodie-geschenk.de') },
  { lang: 'pl', country: 'PL', name: 'Poland', film: true, kids: true, song: S('Muzyczny Podarunek', 'muzyczny-podarunek.pl') },
  { lang: 'el', country: 'GR', name: 'Greece', film: true, kids: true, song: S('Melodia Doro', 'melodia-doro.gr') },
  { lang: 'hu', country: 'HU', name: 'Hungary', film: true, kids: true, song: S('Dallam Ajándék', 'dallamajandek.com') },
  { lang: 'hr', country: 'HR', name: 'Croatia', film: true, kids: true, song: S('Pjesma na dar', 'pjesmanadar.com') },
  { lang: 'sr', country: 'RS', name: 'Serbia', film: true, kids: true, song: S('Muzički poklon', 'muzickipoklon.com') },
  { lang: 'sq', country: 'AL', name: 'Albania and Kosovo', film: true, kids: true },
  { lang: 'lt', country: 'LT', name: 'Lithuania', film: true, kids: true },
  { lang: 'mk', country: 'MK', name: 'North Macedonia', film: true, kids: true },
  { lang: 'no', country: 'NO', name: 'Norway', film: true, kids: true },
  { lang: 'pt', country: 'PT', name: 'Portugal', kids: true, song: S('Prenda Musical', 'prenda-musical.com') },
  { lang: 'sv', country: 'SE', name: 'Sweden', kids: true, song: S('Melodipresent', 'melodipresent.se') },
  { lang: 'uk', country: 'UA', name: 'Ukraine', kids: true, song: S('Пісня подарунок', 'pisnia-podarunok.com') },
  { lang: 'tr', country: 'TR', name: 'Turkey', kids: true, song: S('Melodi Hediye', 'melodihediye.com') },
  ...(['bg:BG:Bulgaria', 'cs:CZ:Czechia', 'nl:NL:Netherlands', 'sk:SK:Slovakia', 'fi:FI:Finland', 'da:DK:Denmark', 'lv:LV:Latvia', 'et:EE:Estonia', 'sl:SI:Slovenia', 'mx:MX:Mexico', 'br:BR:Brazil'].map((x) => {
    const [lang, country, name] = x.split(':'); return { lang, country, name, kids: true }; })),
];
export function market(q: string): Market {
  const f = fold(q.trim());
  const alias: Record<string, string> = { greek: 'el', gr: 'el', romanian: 'ro', polish: 'pl', hungarian: 'hu', italian: 'it', german: 'de', english: 'en', uk: 'en', gb: 'en', ie: 'en', ireland: 'en', serbian: 'sr', croatian: 'hr', albanian: 'sq', kosovo: 'sq', norwegian: 'no', lithuanian: 'lt', macedonian: 'mk', macedonia: 'mk', french: 'fr', spanish: 'es', portuguese: 'pt', swedish: 'sv', ukrainian: 'uk', ukraine: 'uk', ua: 'uk', turkish: 'tr' };
  const k = alias[f] || f;
  const m = MARKETS.find((x) => x.lang === k) || MARKETS.find((x) => fold(x.country) === f) || MARKETS.find((x) => fold(x.name).split(' ').includes(f) || fold(x.name) === f);
  if (!m) throw new Error(`unknown country or language "${q}". Known: ${MARKETS.map((x) => `${x.lang} (${x.name})`).join(', ')}`);
  return m;
}

const mem = new Map<string, { at: number; v: Promise<string> }>();
function page(url: string): Promise<string> {
  const c = mem.get(url);
  if (c && Date.now() - c.at < 600_000) return c.v;
  const v = fetch(url, { headers: { 'user-agent': 'LucidTeamKit/1.0 (robot; own pages)' }, signal: AbortSignal.timeout(12_000) }).then(async (r) => { if (!r.ok) throw new Error(`${url} answered ${r.status}`); return r.text(); });
  mem.set(url, { at: Date.now(), v }); v.catch(() => mem.delete(url));
  return v;
}
/** the JSON object that starts right after `"key":` in a page */
export function objAfter(t: string, key: string, from = 0): any {
  const i = t.indexOf(`"${key}":{`, from); if (i < 0) return null;
  let d = 0, q = false;
  for (let j = i + key.length + 3; j < t.length; j++) {
    const c = t[j];
    if (q) { if (c === '\\') j++; else if (c === '"') q = false; continue; }
    if (c === '"') q = true; else if (c === '{') d++; else if (c === '}' && --d === 0) { try { return JSON.parse(t.slice(i + key.length + 3, j + 1)); } catch { return null; } }
  }
  return null;
}
const strip = (h: string) => h.replace(/<(script|style|svg|noscript)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#39;|&rsquo;/g, '’').replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();
const meta = (h: string) => ({ title: strip(/<title>([\s\S]*?)<\/title>/i.exec(h)?.[1] || ''), description: strip(/<meta name="description" content="([^"]*)"/i.exec(h)?.[1] || ''), headline: strip(/<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(h)?.[1] || '') });

/** Couple / family film. While a price test splits visitors, two people see two prices: then only «from <the lower of the dearest starts>» is safe, so no number is given. */
export function filmPrices(html: string): { list: { what: string; price: string }[]; note: string } {
  const base = objAfter(html, 'prices'), test = objAfter(html, 'priceTest');
  const all = test && Number(test.pct) === 100 && test.prices?.fmts;
  if (all) return { list: test.prices.fmts.map((f: any) => ({ what: `${f.name}${f.d ? ` (${f.d})` : ''}`, price: f.text })), note: 'every new visitor sees this list right now' };
  const list = (base?.lengths || []).map((f: any) => ({ what: `${Math.round(f.seconds / 60)} min`, price: f.text }));
  if (test) return { list: [], note: 'a price test runs here: visitors see two different lists. Put NO price in the post.' };
  if (!list.length) throw new Error('the page shows no prices I can read');
  return { list, note: 'the page\'s normal list' };
}
const cur = (minor: number, c: string) => { const n = minor / 100, t = Number.isInteger(n) ? String(n) : n.toFixed(2); return ({ RON: `${t.replace('.', ',')} lei`, EUR: `${t.replace('.', ',')} €`, PLN: `${t.replace('.', ',')} zł`, GBP: `£${t}`, USD: `$${t}` } as Record<string, string>)[c] || `${t} ${c}`; };

export async function liveFacts(product: string, m: Market): Promise<Record<string, unknown>> {
  const at = new Date().toISOString();
  if (product === 'film') {
    if (!m.film) throw new Error(`the couple / family film is not sold in ${m.name}. It is sold in: ${MARKETS.filter((x) => x.film).map((x) => x.name).join(', ')}`);
    const url = `https://magic-chapter.com/film/${m.lang}`, h = await page(url);
    return { page: url, read_at: at, prices: filmPrices(h), words_on_the_page: { ...meta(h), first_screen: strip(/<div id="fc"[\s\S]{0,60000}/.exec(h)?.[0] || '').slice(0, 700) } };
  }
  if (product === 'song') {
    if (!m.song) throw new Error(`no song shop in ${m.name}`);
    const url = `https://${m.song.domain}`;
    const p = JSON.parse(await page(`${url}/api/pricing`)) as { currency: string; base: number };
    const h = await page(url).catch(() => '');
    return { shop: m.song.shop, page: url, read_at: at, prices: { list: [{ what: 'a song', price: `from ${cur(p.base, p.currency)}` }], note: 'extras cost more; say «from»' }, words_on_the_page: h ? meta(h) : 'page not readable now' };
  }
  if (product === 'santa') {
    const c = JSON.parse(await page('https://magic-chapter.com/api/config')) as { markets: Record<string, { currency: string; base: number }> };
    const url = `https://magic-chapter.com/${m.lang}/`, h = await page(url), k = c.markets[m.country];
    return { page: url, read_at: at, prices: { list: k ? [{ what: 'film for one child', price: cur(k.base, k.currency) }] : [], note: 'check the page once before posting: price tests can run here too' }, words_on_the_page: meta(h) };
  }
  return {}; // hero: nothing on sale
}
export const tagged = (url: string, platform: string, name: string) => `${url}${url.includes('?') ? '&' : '?'}utm_source=${platform}&utm_medium=organic&utm_campaign=${encodeURIComponent(name)}`;
export const kitFile = () => jsonFile<Record<string, any>>('kit.json', {});

/** words that may never stand in a post, and what a hero post must not contain */
const NEVER: [RegExp, string][] = [
  [/\b(for|pentru|per|für|dla|para|pour)\s+(adults?|adul[tț]i|adulti|erwachsene|dorosłych|adultos|adultes)\b/i, 'never «for adults»: it sounds like something else. Say «for couples», «for the family», «for parents and grandparents»'],
  [/(για|за)\s+(ενήλικες|ενηλίκους|одрасле|возрасни)|za\s+odrasle|felnőtteknek|për\s+të\s+rritur|suaugusiems|for\s+voksne/i, 'never «for adults»'],
  [/\b(disney|pixar|marvel|dc comics|netflix)\b/i, 'no names of other companies'],
  [/\b(24|48)\s*(h|ore|hours|ώρες|Stunden|godzin)\b.{0,30}(garant|guarant|εγγύη)/i, 'no guaranteed delivery times'],
];
export function checkWords(texts: string[], hero: boolean): string[] {
  const out: string[] = [], late = new Date(Date.now() + 2 * 3600e3).toISOString().slice(0, 10);
  for (const t of texts) {
    for (const [re, why] of NEVER) if (re.test(t)) out.push(`«${t.slice(0, 60)}»: ${why}`);
    if (hero && (/\d+([.,]\d+)?\s*(lei|ron|€|eur|zł|pln|£|\$|ft|din|kr|lek|ден)/i.test(t) || /[€£$]\s*\d/.test(t))) out.push(`«${t.slice(0, 60)}»: the hero films are not on sale yet, no price`);
    if (hero && /(https?:|www\.|\.(ro|com|gr|it|de|pl|hu)\b|link in bio|link în bio|comand[ăa]|order now|παράγγειλε|bestell|zamów)/i.test(t)) out.push(`«${t.slice(0, 60)}»: the hero films are not on sale yet, no link and no call to order`);
    if (late > '2027-01-04' && late < '2027-11-01' && /cr[aă]ciun|christmas|χριστούγενν|natale|weihnacht|święt|karácsony|božić|божић|krishtlindj|kalėd|jul(en|e)?\b|noël|navidad|natal\b/i.test(t)) out.push(`«${t.slice(0, 60)}»: no Christmas words after 4 January`);
  }
  return out;
}
