/** Material and facts for organic posts: search, look, get, kit, make. Read-only towards shops and databases. */
import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { appQuery, roQuery } from '../db.js';
import { fold, isOpen, item, jsonFile, seasonNote, visible, type Item } from '../organic/catalog.js';
import { checkWords, kitFile, liveFacts, market, MARKETS, tagged } from '../organic/kit.js';
import { linkFor, store } from '../organic/store.js';
import { tool } from './registry.js';

const DAY = 86_400;
const HERO_RULE = 'NOT ON SALE YET: teaser only. «Coming soon» is allowed; no price, no link, no date, no «order». Never write «Disney» or «like Disney», no hint at a studio film. Ask Stefan before each post.';
const ENDING = 'ENDING: only for people who have seen the film, not as a teaser';
const permission = (i: Item) => (i.ending ? `only: ${ENDING}. ${i.sale?.length ? i.condition : 'The film is not on sale yet, so do not post it now'}` : i.product === 'hero' && !i.sale?.length ? `only as a teaser. ${HERO_RULE}` : i.may === 'yes' ? 'yes' : `only: ${i.condition}`);
const card = (i: Item) => ({
  id: i.id, kind: i.kind, product: i.product, title: i.title, shows: i.shows, language: i.langs.join(', ') || 'no speech, fits every country',
  words_on_the_picture: i.text, formats: i.formats.map((f) => `${f.shape}${f.sec ? ` ${Math.round(f.sec)} s` : ''} (${f.small ? `${f.smallMb} MB small, ` : ''}${f.mb} MB)`).join(' · '),
  may_be_posted: permission(i), ...(seasonNote(i) ? { not_now: seasonNote(i) } : {}), ...(i.approved ? {} : { waiting: 'card not approved by main yet' }),
});

// ── media_search ──
const KINDS = ['ad', 'trailer', 'sample_film', 'clip', 'still', 'photo_to_hero', 'presenter', 'song', 'music', 'logo', 'review', 'family_clip', 'customer_song_post'] as const;
const PRODUCTS = ['film', 'song', 'santa', 'hero', 'brand'] as const;
const SYN: string[][] = [['couple', 'cuplu', 'ζευγαρι', 'love', 'dragoste', 'romantic'], ['family', 'familie', 'οικογενεια'], ['grandparents', 'bunici', 'grandmother', 'bunica', 'grandfather', 'bunic'], ['unicorn', 'unicorni', 'inorog'], ['dinosaur', 'dinosaurs', 'dinozaur', 'dinozauri'], ['cinderella', 'cenusareasa'], ['snowwhite', 'alba', 'snow white'], ['song', 'songs', 'cantec', 'melodie', 'music'], ['dog', 'caine'], ['cat', 'pisica'], ['child', 'copil', 'girl', 'boy', 'kid'], ['sea', 'mare', 'beach'], ['snow', 'zapada', 'winter', 'iarna'], ['night', 'noapte'], ['dance', 'dans', 'waltz', 'vals'], ['forest', 'padure'], ['parents', 'parinti']];
const words = (q: string) => fold(q).split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2 && !/^(the|for|and|with|video|clip|film|reel|post|pentru|din|cu|un|una)$/.test(w));

const REVIEW_COND = 'as a written quote only: FIRST NAME ONLY (no town, no photo), word for word; a shortened quote must keep its meaning; a translation is marked «translated»';
async function reviews(lang: string | undefined, limit: number) {
  const r = await roQuery('santa', `SELECT f.id, f.lang, f.kind, f.rating, coalesce(nullif(f.liked,''), f.comment) AS words, f."testimonialName" AS first_name, f."createdAt"::date::text AS day
    FROM "Feedback" f WHERE f."testimonialOk" AND NOT coalesce(f.robot,false) AND f.rating >= 4 AND length(coalesce(nullif(f.liked,''), f.comment, '')) > 20 AND length(f."testimonialName") > 1
      AND coalesce(f.email,'') !~* '(qa\\+|@magic-chapter\\.com|example\\.com)' ${lang ? 'AND f.lang = $2' : ''}
      AND NOT EXISTS (SELECT 1 FROM "ConsentLog" c WHERE c."orderId" = f."orderId" AND c.tier = 'testimonial' AND c.action = 'revoked'
        AND c."createdAt" >= (SELECT max(g."createdAt") FROM "ConsentLog" g WHERE g."orderId" = f."orderId" AND g.tier = 'testimonial' AND g.action = 'granted'))
    ORDER BY f.rating DESC, f."createdAt" DESC LIMIT $1`, lang ? [limit, lang] : [limit]);
  // never a child's name or a contact in a quote: a review that names somebody after «my son / daughter» stays readable, the rule says so
  return r.rows.map((x: any) => ({ id: `review-${x.id}`, kind: 'review', product: x.kind === 'film' ? 'santa' : 'film', language: x.lang, stars: x.rating, words: String(x.words).slice(0, 700), first_name: x.first_name, may_be_posted: `${REVIEW_COND}. If the words name a child, leave that sentence out.` }));
}
const CLIP_SQL = `WITH l AS (SELECT DISTINCT ON ("orderId", tier) "orderId", tier, action FROM "ConsentLog" WHERE tier IN ('social','face','guardian') ORDER BY "orderId", tier, "createdAt" DESC)
  SELECT c.key, c.size, o.language AS lang, c."createdAt"::date::text AS day FROM "ReactionClip" c JOIN "Order" o ON o.id = c."orderId"
  WHERE c.status = 'approved' AND (SELECT count(*) FROM l WHERE l."orderId" = c."orderId" AND l.action = 'granted') = 3 ORDER BY c."createdAt" DESC`;
const clipId = (key: string) => 'family-' + Buffer.from(key.replace(/^reactions\//, '')).toString('hex').slice(-14);
const CLIP_COND = 'only on our own Instagram and Facebook pages (not TikTok, not YouTube, not in ads); first name of the child at most, never the family name or town. The parent can withdraw it: take a link again before posting, and delete the post if we ask';
async function familyClips() {
  const r = await roQuery('santa', CLIP_SQL);
  return r.rows.filter((x: any) => store.size(`clips/${String(x.key).replace(/^reactions\//, '')}`) !== null)
    .map((x: any) => ({ key: `clips/${String(x.key).replace(/^reactions\//, '')}`, card: { id: clipId(x.key), kind: 'family_clip', product: 'santa', language: x.lang, shows: 'a real family watching their Santa film (filmed by the parents)', mb: Math.round(Number(x.size) / 1e5) / 10, may_be_posted: CLIP_COND, season: "Christmas film: best from November to 4 January" } }));
}

// Songs whose buyer asked us to post them: only OUR OWN post may be shared again, never the song file or the order.
async function askedSongs(lang: string | undefined, limit: number) {
  const L: Record<string, string> = { melodie: 'ro', manele: 'ro', regalo: 'it', cadeau: 'fr', cancion: 'es' }, out: any[] = [], errors: string[] = [];
  await Promise.all(Object.entries(L).filter(([, l]) => !lang || l === lang).map(async ([db, l]) => {
    try {
      const r = await roQuery(db, `SELECT x.key AS platform, x.value #>> '{}' AS url, o."publishRequest"->>'requestedAt' AS day FROM "Order" o, jsonb_each(o."publishRequest"->'links') x
        WHERE to_jsonb(o)->>'refundedAt' IS NULL AND jsonb_typeof(o."publishRequest"->'links') = 'object' AND x.value #>> '{}' LIKE 'https://%' ORDER BY 3 DESC NULLS LAST LIMIT $1`, [limit]);
      for (const x of r.rows as any[]) out.push({ kind: 'customer_song_post', product: 'song', shop: db, language: l, where: x.platform, our_post: x.url, asked_on: String(x.day || '').slice(0, 10), may_be_posted: 'only by sharing OUR OWN post (repost, stitch, link): the buyer asked for that post. Do not cut the song out, do not add the buyer’s story or name' });
    } catch (e) { errors.push(`${db}: ${(e as Error).message}`); }
  }));
  return { out: out.sort((a, b) => (a.asked_on < b.asked_on ? 1 : -1)).slice(0, limit), errors };
}

tool({
  name: 'media_search', title: 'Find videos, pictures, sounds and reviews for a post', gate: isOpen,
  description: 'Search everything we may use in organic posts (Reels, TikTok, Shorts, stories, carousels): finished ads, trailers, sample films, clean clips without text, stills, drawings, «photo becomes hero» pairs, presenters, our own songs and music, logos, reviews with permission, family clips, our posts of songs whose buyer asked for it (kind customer_song_post). Every hit says what it shows and whether it may be posted. Use media_look to SEE a hit before choosing it. Products: film = the couple / family / parents film, song = song shops, santa = the kids Santa film (Christmas only), hero = kids hero films (NOT ON SALE YET, teaser only), brand = logos and fonts. Never take posting material from sql, order or other tools: customers\' photos, films, songs and letters are never posting material.',
  input: {
    query: z.string().optional().describe('free words, English or Romanian: «grandmother dance», «unicorn night», «dog snow»'),
    product: z.enum(PRODUCTS).optional(), kind: z.enum(KINDS).optional(),
    language: z.string().optional().describe('language or country (el, Greece, ro …). Clips without speech are always included'),
    shape: z.enum(['9:16', '1:1', '4:5', '16:9']).optional(), without_text: z.boolean().optional().describe('only material with no words on the picture'),
    max_seconds: z.number().optional(), include_out_of_season: z.boolean().optional(), limit: z.number().int().min(1).max(60).optional(),
  },
  async run(a, ctx) {
    const lang = a.language ? market(a.language).lang : undefined, lim = a.limit ?? 15;
    if (a.kind === 'review') { const r = await reviews(lang, lim); return { data: { found: r.length, results: r }, rows: r.length }; }
    if (a.kind === 'family_clip') { const r = (await familyClips()).map((x) => x.card).filter((x) => !lang || x.language === lang).slice(0, lim); return { data: { found: r.length, results: r }, rows: r.length }; }
    if (a.kind === 'customer_song_post') { const r = await askedSongs(lang, lim); return { data: { found: r.out.length, results: r.out, ...(r.errors.length ? { unknown_for: r.errors } : {}) }, rows: r.out.length }; }
    const w = a.query ? words(a.query) : [];
    const pool = visible(ctx.person).filter((i) => (!a.product || i.product === a.product) && (!a.kind || i.kind === a.kind) && (!a.shape || i.formats.some((f) => f.shape === a.shape))
      && (!a.without_text || i.text === 'none') && (!lang || !i.langs.length || i.langs.includes(lang)) && (!a.max_seconds || i.formats.some((f) => !f.sec || f.sec <= (a.max_seconds as number))));
    const now = a.include_out_of_season ? pool : pool.filter((i) => !seasonNote(i));
    const scored = now.map((i) => {
      const hay = fold([i.title, i.shows, i.tags.join(' '), i.kind, i.product].join(' ')), said = fold(i.spoken?.text || '');
      let s = lang && i.langs.includes(lang) ? 1.5 : 0;
      for (const x of w) { const g = SYN.find((y) => y.includes(x)) || [x]; if (g.some((y) => hay.includes(y))) s += 3; else if (g.some((y) => said.includes(y))) s += 1; }
      if (i.ending) s -= 0.5;   // what gives the ending away comes after the rest
      return { i, s, hit: !w.length || s >= 0.5 && (lang && i.langs.includes(lang) ? s > 1.5 : true) };
    }).filter((x) => x.hit).sort((x, y) => y.s - x.s);
    const out = scored.slice(0, lim).map((x) => card(x.i));
    const hidden = pool.length - now.length;
    return { data: { found: scored.length, shown: out.length, ...(hidden ? { out_of_season_hidden: hidden } : {}), ...(out.length ? {} : { hint: 'Nothing fits all words. Try fewer words, or drop kind / shape. make_post can turn 16:9 into 9:16.' }), results: out }, rows: out.length };
  },
});

tool({
  name: 'media_look', title: 'See a video or picture before using it', gate: isOpen,
  description: 'Shows up to 4 items as pictures: a strip of frames with the seconds written under them (or the picture itself), plus the spoken words, who is in it, where it comes from and the licence note. Always look before you choose: titles do not show faces, text or framing. The seconds in the strip are the ones make_post uses for «from» and «to».',
  input: { ids: z.array(z.string()).min(1).max(4) },
  async run(a, ctx) {
    const list = a.ids.map((id) => item(id, ctx.person));
    const images = list.filter((i) => i.strip && store.size(i.strip) !== null).map((i) => ({ mime: 'image/jpeg', data: store.read(i.strip as string) }));
    return { data: { items: list.map((i) => ({ ...card(i), picture: i.strip ? `picture ${list.filter((x) => x.strip).indexOf(i) + 1} below` : 'no picture (sound only)', spoken_words: i.spoken ? `${i.spoken.text} (written down by a machine: do not copy its spelling)` : i.langs.length && i.kind !== 'still' ? `speech in ${i.langs[0]}, not written down` : 'no speech', ...(i.scenes?.length ? { clean_scenes: i.scenes.map((x) => `${x[0]}–${x[1]}`).join(' · '), note: 'seconds of whole scenes without a title card or a cut: use these for «from» and «to»' } : {}), music: i.music || 'none', people: i.people, made_by: i.source, licence: i.licence, ...(i.ai ? { ai: 'made with AI: switch on the «AI content» setting of the app when posting. No AI text on the picture itself.' } : {}) })) }, rows: list.length, images };
  },
});

tool({
  name: 'media_get', title: 'Download links for posting material', gate: isOpen,
  description: 'Gives a download link for up to 5 items (24 hours; family clips 1 hour). size «small» is enough for looking and for most posts, «original» for editing. If you can run commands (Claude Code), download with curl -L -o. If you cannot open links (claude.ai in the browser), give the link to the person to click, or let make_post build the finished post on our server.',
  input: { ids: z.array(z.string()).min(1).max(5), size: z.enum(['small', 'original']).optional(), shape: z.enum(['9:16', '1:1', '4:5', '16:9']).optional() },
  async run(a, ctx) {
    const links: string[] = [], info: unknown[] = [];
    const fam = a.ids.some((x) => x.startsWith('family-')) ? await familyClips() : [];
    for (const id of a.ids) {
      if (id.startsWith('family-')) {
        const c = fam.find((x) => x.card.id === id); if (!c) throw new Error(`"${id}" is not available: the family may have withdrawn it. Do not post it; if it is already posted, tell Stefan.`);
        const l = linkFor(c.key, ctx.person, 3600); links.push(`${id}: ${l.url}`); info.push({ id, ends: l.ends, may_be_posted: c.card.may_be_posted }); continue;
      }
      const i = item(id, ctx.person), f = i.formats.find((x) => x.shape === a.shape) || i.formats[0];
      const key = a.size === 'original' || !f.small ? f.key : f.small, l = linkFor(key, ctx.person, DAY);
      links.push(`${id}: ${l.url}`); info.push({ id, shape: f.shape, ends: l.ends, may_be_posted: permission(i), ...(seasonNote(i) ? { not_now: seasonNote(i) } : {}) });
    }
    return { data: { files: info, note: 'The links end by themselves. Send them only to the person you work for.' }, rows: links.length, links };
  },
});

tool({
  name: 'post_kit', title: 'Everything needed to write a post for one country', gate: isOpen,
  description: 'Brand, voice, live price, page link with a tracking tag, the words on our live page in that language, hooks, caption examples, what we may and may never say, sizes per platform, dates worth a post in the next 60 days, questions customers really ask, true facts on how a film is made. Call it BEFORE writing any text. Prices are read from the live page at that moment: if the answer says «no price», leave the price out. Write the post natively in the language, do not translate word for word.',
  input: { product: z.enum(['film', 'song', 'santa', 'hero']), country: z.string().describe('country or language: Greece, el, RO …'), platform: z.enum(['instagram', 'facebook', 'tiktok', 'youtube']).optional(), post_name: z.string().optional().describe('short name for the tracking tag, e.g. «valentine-reel-1»') },
  async run(a) {
    const m = market(a.country), k = kitFile(), pl = a.platform || 'instagram', p = k.products?.[a.product] || {};
    const live: any = await liveFacts(a.product, m).catch((e) => ({ unreadable: `${(e as Error).message}. Put no price in the post.` }));
    const today = new Date().toISOString().slice(0, 10), end = new Date(Date.now() + 60 * DAY * 1000).toISOString().slice(0, 10);
    const open = Object.entries((k.hero_sale || {}) as Record<string, { countries: string[]; page: string }>).filter(([, x]) => x.countries.includes(m.country));
    const dates = (k.dates || []).filter((d: any) => d.day >= today && d.day <= end && (d.countries === '*' || d.countries.includes(m.country)));
    const name = fold(a.post_name || `${a.product}-${m.lang}-${today}`).replace(/[^a-z0-9]+/g, '-').slice(0, 40);
    return { data: {
      country: m.name, language: m.lang, product: p.what, ...(a.product === 'hero' ? { RULE: open.length ? `On sale in this country: ${open.map(([n, x]) => `${n} (${x.page})`).join(', ')}. Take the price from that page yourself or leave it out. Every other story: ${HERO_RULE}` : HERO_RULE } : {}),
      live: a.product === 'hero' ? (open.length ? { pages: open.map(([n, x]) => ({ story: n, link: tagged(x.page, pl, name) })) } : 'nothing on sale: no page, no price') : live, ...(live.page && a.product !== 'hero' ? { link: tagged(live.page, pl, name) } : {}),
      brand: k.brand, how_we_talk: k.voice, hooks: p.hooks, caption_examples: p.captions, we_may_say: p.may_say, never: [...(k.never || []), ...(p.never || [])],
      platform: k.platforms?.[pl], dates, questions_people_ask: p.questions, how_it_is_made: p.how_made, post_ideas: p.ideas, material: `media_search(product:"${a.product}", language:"${m.lang}")`, before_posting: k.checklist,
    } };
  },
});

// ── make_post ──
/** minutes until a post is ready, from the last twenty real ones (two minutes when there are none yet) */
async function aboutMinutes(id?: string): Promise<number> {
  const r = await appQuery(`SELECT (SELECT coalesce(avg(s),120) FROM (SELECT extract(epoch FROM done_at-started_at) s FROM organic_jobs WHERE state='ready' ORDER BY done_at DESC LIMIT 20) x)::float AS one,
    (SELECT count(*) FROM organic_jobs WHERE state IN ('waiting','running') AND at < coalesce((SELECT at FROM organic_jobs WHERE id=$1), now()))::int AS ahead`, [id ?? '']);
  return Math.max(2, Math.ceil(((r.rows[0].ahead + 1) * r.rows[0].one) / 60) + 1);
}
const TEXT = z.object({ text: z.string().min(1).max(160), from: z.number().min(0).optional(), to: z.number().min(0).optional(), place: z.enum(['top', 'middle', 'bottom']).optional() });
tool({
  name: 'make_post', title: 'Build a finished video or carousel on our server', readOnly: false, gate: isOpen,
  description: 'Builds the finished post from our own approved material: up to 10 parts (videos or stills), each trimmed; 9:16, 4:5, 1:1 or 16:9 with faces kept in the picture; words on the picture in our font (all our alphabets), moved away from faces by itself; one of our own musics or the original sound; our end card. kind «carousel» makes up to 10 pictures with words. Answers with a job number at once; says about how many minutes it will take (tell the person); then ask make_post_status. Nothing is posted: a person downloads the result, looks at it and posts it. Look at every part with media_look first and use its seconds. Keep one part at 2 seconds or more, texts short (6 to 9 words), and leave out what the picture already says.',
  input: {
    kind: z.enum(['video', 'carousel']), name: z.string().min(2).max(60).describe('short name of the post'),
    shape: z.enum(['9:16', '4:5', '1:1', '16:9']),
    parts: z.array(z.object({ id: z.string(), from: z.number().min(0).optional().describe('video: second to start at; carousel: the second to take the picture from'), to: z.number().min(0).optional(), text: z.string().max(160).optional().describe('words on this part'), place: z.enum(['top', 'middle', 'bottom']).optional(), focus: z.enum(['left', 'center', 'right']).optional().describe('which side to keep when a wide picture becomes a tall one; leave it out and faces decide') })).min(1).max(10),
    texts: z.array(TEXT).max(8).optional().describe('words over the whole video, seconds of the finished video'),
    sound: z.string().optional().describe('«original» (default for parts with speech), «none», or the id of one of our musics (media_search kind music or song)'),
    brand: z.enum(['magic_chapter', 'song_shop']).optional().describe('whose post it is: magic_chapter puts our logo on the end card; song_shop puts no logo (write the shop’s address in end_card.small). Posts with one of our songs as the sound are song_shop by themselves'),
    end_card: z.object({ line: z.string().min(1).max(90), small: z.string().max(60).optional().describe('e.g. the page address') }).optional(),
  },
  async run(a, ctx) {
    const parts = a.parts.map((p) => ({ p, i: item(p.id, ctx.person) }));
    const bad = parts.filter((x) => !x.i.formats.length || !['yes', 'only'].includes(x.i.may) || ['song', 'music', 'logo', 'review'].includes(x.i.kind));
    if (bad.length) throw new Error(`these can't be parts of a post: ${bad.map((x) => x.i.id).join(', ')}`);
    const off = parts.filter((x) => seasonNote(x.i)); if (off.length) throw new Error(`out of season: ${off.map((x) => `${x.i.id} (${seasonNote(x.i)})`).join('; ')}`);
    const hero = parts.some((x) => x.i.product === 'hero' && !x.i.sale?.length);
    const wrong = checkWords([...a.parts.map((p) => p.text || ''), ...(a.texts || []).map((t) => t.text), a.end_card?.line || '', a.end_card?.small || ''].filter(Boolean), hero);
    if (wrong.length) throw new Error(`change these words: ${wrong.join(' | ')}`);
    let total = 0;
    const spec: any = { kind: a.kind, name: a.name, shape: a.shape, texts: a.texts || [], end_card: a.end_card || null, brand: 'magic', parts: [] };
    for (const { p, i } of parts) {
      const f = i.formats.find((x) => x.shape === a.shape) || i.formats[0], from = p.from ?? 0;
      if (f.sec && a.kind === 'video') {
        const to = Math.min(p.to ?? f.sec, f.sec); if (to - from < 1) throw new Error(`${i.id}: from ${from} to ${to} is too short (at least 1 second, better 2 or more; the video has ${f.sec.toFixed(1)} s)`);
        total += to - from; spec.parts.push({ key: f.key, video: true, from, to, text: p.text, place: p.place, focus: p.focus, crop: i.text === 'none', shape: f.shape });
      } else { if (f.sec && from > f.sec - 0.1) throw new Error(`${i.id}: second ${from} is after the end`); const d = Math.min(Math.max((p.to ?? 3) - (f.sec ? 0 : from), 2), 8); if (a.kind === 'video') total += d; spec.parts.push({ key: f.key, video: !!f.sec, from: f.sec ? from : 0, dur: d, text: p.text, place: p.place, focus: p.focus, crop: i.text === 'none', shape: f.shape }); }
    }
    if (total > 90) throw new Error(`the parts are ${Math.round(total)} s together; at most 90`);
    const marks: string[] = parts.map(({ i }) => `${i.id}: ${permission(i)}`);
    spec.sound = 'original';
    if (a.kind === 'video' && a.sound && a.sound !== 'original') {
      if (a.sound === 'none') spec.sound = 'none';
      else { const s = item(a.sound, ctx.person); if (!['music', 'song'].includes(s.kind)) throw new Error('sound must be «original», «none» or the id of a music / song'); spec.sound = 'music'; spec.music = s.formats[0].key; if (s.kind === 'song') spec.brand = 'song'; marks.push(`${s.id}: ${permission(s)}; ${s.licence}`); }
    }
    if (a.brand) spec.brand = a.brand === 'song_shop' ? 'song' : 'magic';
    if (parts.some((x) => x.i.ai)) marks.push('Made with AI: switch on the «AI content» setting of the app when posting.');
    const q = await appQuery(`SELECT count(*)::int n FROM organic_jobs WHERE person = $1 AND state IN ('waiting','running')`, [ctx.person]);
    if (q.rows[0].n >= 5) throw new Error('5 posts of yours are already waiting. Wait for one to finish.');
    const id = `post-${randomBytes(5).toString('hex')}`;
    await appQuery('INSERT INTO organic_jobs (id, person, spec, marks) VALUES ($1,$2,$3,$4)', [id, ctx.person, JSON.stringify(spec), JSON.stringify([...new Set(marks)])]);
    const mins = await aboutMinutes(id);
    return { data: { job: id, state: 'waiting', seconds: a.kind === 'video' ? Math.round(total) : undefined, ready_in: `about ${mins} minutes (posts are built one at a time; at a very busy moment the server stands still for a while, then it takes longer)`, next: `Tell the person how long it will about take. Then make_post_status(job: "${id}").`, marks: [...new Set(marks)] } };
  },
});
tool({
  name: 'make_post_status', title: 'Is my post ready?', gate: isOpen,
  description: 'The state of a make_post job. When it is ready: a picture strip of the result (LOOK at it: faces, words, order) and a download link. Without a job number: your last 10 jobs. Results are deleted after 7 days.',
  input: { job: z.string().optional() },
  async run(a, ctx) {
    if (!a.job) { const r = await appQuery(`SELECT id, spec->>'name' AS name, state, note, at FROM organic_jobs WHERE person = $1 ORDER BY at DESC LIMIT 10`, [ctx.person]); return { data: { jobs: r.rows }, rows: r.rowCount ?? 0 }; }
    const r = await appQuery(`SELECT * FROM organic_jobs WHERE id = $1 AND (person = $2 OR $2 = 'owner')`, [a.job, ctx.person]); const j = r.rows[0];
    if (!j) throw new Error('no such job (or it belongs to somebody else)');
    if (j.state !== 'ready') return { data: { job: j.id, state: j.state, note: j.note || (j.state === 'waiting' ? 'waiting for a free moment on the server' : ''), waiting_minutes: Math.round((Date.now() - new Date(j.at).getTime()) / 60000), ...(j.state === 'failed' ? {} : { ready_in: `about ${await aboutMinutes(j.id)} minutes, longer while the server is very busy` }) } };
    const files = (j.files as string[]).filter((f) => store.size(f) !== null);
    if (!files.length) return { data: { job: j.id, state: 'deleted', note: 'results are kept 7 days; make it again' } };
    const strip = files.find((f) => f.endsWith('_strip.jpg')), out = files.filter((f) => f !== strip);
    return { data: { job: j.id, state: 'ready', name: j.spec.name, marks: j.marks, note: j.note, check: 'Look at the strip: is every face whole, is every word right? Then a person watches it once with sound before posting.' }, rows: out.length,
      images: strip ? [{ mime: 'image/jpeg', data: store.read(strip) }] : [], links: out.map((f) => `${f.split('/').pop()}: ${linkFor(f, ctx.person, DAY).url}`) };
  },
});

tool({
  name: 'post_results', title: 'What we posted and what worked', gate: isOpen,
  description: 'What went out on our TikTok and YouTube channels (from our posting tool), and our best Meta ads by our own real sales as a source of hooks. Views are not available through this tool: it says so instead of guessing.',
  input: { days: z.number().int().min(1).max(60).optional() },
  async run(a) {
    const s = jsonFile<any>('results.json', {});
    const jobs = await appQuery(`SELECT count(*)::int made, count(*) FILTER (WHERE state='ready')::int ready FROM organic_jobs WHERE at > now() - ($1||' days')::interval`, [String(a.days ?? 30)]);
    return { data: { ...s, made_with_make_post: jobs.rows[0], views: 'UNKNOWN: our posting service gives no views, and no key for them is connected. Read them in the app.', best_ads: 'meta_insights(account, level:"ad") gives spend and our own sales per ad.' } };
  },
});
void MARKETS;
