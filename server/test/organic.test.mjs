import test from 'node:test';
import assert from 'node:assert/strict';
process.env.ORGANIC_LINK_SECRET = 'test-secret-for-tests-only';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
process.env.ORGANIC_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'organic-'));
const { linkFor, checkLink, okKey } = await import('../dist/organic/store.js');
const { filmPrices, checkWords, market, objAfter } = await import('../dist/organic/kit.js');
const parts = (u) => { const m = /\/m\/([^/]+)\/([^/]+)\/([^/]+)\/(.+)$/.exec(u); return [m[1], m[2], m[3], m[4]]; };
test('a link opens its own file only, for its own person, until it ends', () => {
  const [e, w, s, k] = parts(linkFor('files/a.mp4', 'edi', 60).url);
  assert.equal(checkLink(e, w, s, k), 'ok');
  assert.equal(checkLink(e, w, s, 'files/b.mp4'), 'bad');
  assert.equal(checkLink(e, 'adrian', s, k), 'bad');
  assert.equal(checkLink((parseInt(e, 36) + 999).toString(36), w, s, k), 'bad');
  const [e2, w2, s2, k2] = parts(linkFor('files/a.mp4', 'edi', -5).url); assert.equal(checkLink(e2, w2, s2, k2), 'ended');
});
test('no way out of the media folder', () => { for (const k of ['../data/keys.json', 'files/../../x', '/etc/passwd', 'a//b', 'files/a b.mp4']) assert.equal(okKey(k), false, k); });
test('a running price test gives no price, a finished one gives the new list', () => {
  const page = (pct) => `x{"prices":{"lengths":[{"seconds":120,"text":"14,99 €"}]},"priceTest":{"pct":${pct},"prices":{"fmts":[{"name":"A","text":"19,99 €"}]}}}`;
  assert.deepEqual(filmPrices(page(50)).list, []); assert.match(filmPrices(page(50)).note, /NO price/);
  assert.equal(filmPrices(page(100)).list[0].price, '19,99 €');
  assert.equal(filmPrices('{"prices":{"lengths":[{"seconds":120,"text":"14,99 €"}]}}').list[0].price, '14,99 €');
  assert.throws(() => filmPrices('<html>'));
});
test('words that may not stand on a post', () => {
  for (const t of ['Un film pentru adulți', 'A film for adults', 'Ταινία για ενήλικες', 'Like a Pixar film']) assert.equal(checkWords([t], false).length, 1, t);
  for (const t of ['19,99 €', 'Comandă pe site', 'magic-chapter.com', '49 lei']) assert.ok(checkWords([t], true).length >= 1, t);
  assert.deepEqual(checkWords(['Έφτιαξε τούρτα με αλάτι.', 'magic-chapter.com/film/el', 'Pentru părinți și bunici'], false), []);
});
test('countries by language, code and name', () => { assert.equal(market('Greece').lang, 'el'); assert.equal(market('GR').lang, 'el'); assert.equal(market('RO').lang, 'ro'); assert.equal(market('uk').lang, 'en'); assert.throws(() => market('Mars')); });
test('JSON in a page is read to its own end', () => assert.deepEqual(objAfter('..."a":{"b":"}\\"","c":{"d":1}},"e":2', 'a'), { b: '}"', c: { d: 1 } }));
test('R2: an address for one listed file, with an end, never a family clip', async () => {
  const { r2Url, r2Size } = await import('../dist/organic/r2.js');
  Object.assign(process.env, { MEDIA_R2_ENDPOINT: 'https://store.example.com', MEDIA_R2_BUCKET: 'test', MEDIA_R2_ACCESS_KEY_ID: 'ID', MEDIA_R2_SECRET_ACCESS_KEY: 'example' });
  fs.writeFileSync(path.join(process.env.ORGANIC_DIR, 'r2.json'), JSON.stringify({ 'files/a.mp4': [5, 'x'], 'clips/f.mp4': [5, 'x'] }));
  assert.equal(r2Size('files/a.mp4'), 5); assert.equal(r2Size('files/b.mp4'), null); assert.equal(r2Size('clips/f.mp4'), null); assert.equal(r2Size('constructor'), null);
  const u = new URL(r2Url('files/a.mp4', 90, { 'content-type': 'video/mp4' }, new Date('2026-12-28T10:00:00Z')));
  assert.equal(u.pathname, '/test/files/a.mp4'); assert.equal(u.searchParams.get('X-Amz-Expires'), '90'); assert.equal(u.searchParams.get('X-Amz-Date'), '20261228T100000Z'); assert.match(u.searchParams.get('X-Amz-Signature'), /^[0-9a-f]{64}$/);
  assert.ok(!u.href.includes('example&') && !u.search.includes('secret'));
  process.env.MEDIA_R2_OFF = '1'; assert.equal(r2Size('files/a.mp4'), null); delete process.env.MEDIA_R2_OFF;
});
