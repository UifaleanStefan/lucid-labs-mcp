#!/usr/bin/env python3
"""Our posting files on Cloudflare R2 (S3 signature, standard library only). Runs ON THE MAIN BOX as root. Address, key and bucket are the
MEDIA_R2_* lines of the two settings files there; nothing of it stands here and nothing is ever printed.
   r2.py up      sends every new file of media/files and media/small, reads it back, compares size + sha256, then writes it into r2.json
   r2.py free    deletes the copy on the disk of every file that r2.json knows with the same size and sha256
   r2.py down    way back: brings everything to the disk again (then MEDIA_R2_OFF=1 in .env and run.sh)
   r2.py drop    deletes files on R2 that no card uses any more (catalog.json) and only those; r2.py ls | buckets | make"""
import concurrent.futures as cf, datetime, hashlib, hmac, http.client, json, os, re, sys, time, urllib.parse as U
def settings():
    e = dict(os.environ)
    for f in ('/opt/lucid-mcp/.env', '/opt/lucid-mcp/secrets.env'):
        if os.path.exists(f):
            for l in open(f, encoding='utf8'):
                k, s, v = l.rstrip('\n').partition('=')
                if s and k.startswith('MEDIA_R2_') and k not in os.environ: e[k] = v.strip().strip('"\'')
    return e
E = settings(); HOST = U.urlparse(E.get('MEDIA_R2_ENDPOINT', '')).netloc; KEY, SEC = E.get('MEDIA_R2_ACCESS_KEY_ID', ''), E.get('MEDIA_R2_SECRET_ACCESS_KEY', ''); BUCKET = E.get('MEDIA_R2_BUCKET', '')
def call(method, path, q='', body=None, size=0, sha='UNSIGNED-PAYLOAD', extra=None, sink=None):
    now = datetime.datetime.now(datetime.timezone.utc); ts = now.strftime('%Y%m%dT%H%M%SZ'); day = ts[:8]
    h = {'host': HOST, 'x-amz-content-sha256': sha, 'x-amz-date': ts, **(extra or {})}
    names = ';'.join(sorted(h)); canon = '\n'.join([method, U.quote(path), q, ''.join(f'{k}:{h[k]}\n' for k in sorted(h)), names, sha])
    scope = f'{day}/auto/s3/aws4_request'; to = '\n'.join(['AWS4-HMAC-SHA256', ts, scope, hashlib.sha256(canon.encode()).hexdigest()])
    k = ('AWS4' + SEC).encode()
    for p in (day, 'auto', 's3', 'aws4_request'): k = hmac.new(k, p.encode(), hashlib.sha256).digest()
    h['authorization'] = f'AWS4-HMAC-SHA256 Credential={KEY}/{scope}, SignedHeaders={names}, Signature={hmac.new(k, to.encode(), hashlib.sha256).hexdigest()}'
    if body is not None: h['content-length'] = str(size)
    c = http.client.HTTPSConnection(HOST, timeout=120)
    try:
        c.request(method, U.quote(path) + ('?' + q if q else ''), body=body, headers=h); r = c.getresponse(); hd = {a.lower(): b for a, b in r.getheaders()}
        if sink:
            while True:
                b = r.read(1 << 20)
                if not b: break
                sink(b)
            return r.status, hd, b''
        return r.status, hd, r.read()
    finally: c.close()
def sha(f):
    h = hashlib.sha256()
    with open(f, 'rb') as s:
        for b in iter(lambda: s.read(1 << 20), b''): h.update(b)
    return h.hexdigest()
def ls():
    out, tok = {}, ''
    while True:
        q = 'list-type=2' if not tok else f'continuation-token={U.quote(tok, safe="")}&list-type=2'
        s, _, b = call('GET', f'/{BUCKET}', q); t = b.decode()
        if s != 200: raise SystemExit(f'list: {s} {re.findall("<Code>(.*?)<", t)}')
        for x in re.findall(r'<Contents>(.*?)</Contents>', t, re.S): out[re.search('<Key>(.*?)<', x)[1]] = int(re.search('<Size>(.*?)<', x)[1])
        m = re.search('<NextContinuationToken>(.*?)<', t)
        if not m: return out
        tok = m[1]
M, ORG = '/opt/lucid-mcp/media', '/opt/lucid-mcp/data/organic'; IDX = ORG + '/r2.json'
TOPS = ('files', 'small')   # never clips (families) and never results
def load(): return json.load(open(IDX)) if os.path.exists(IDX) else {}
def save(i):
    open(IDX + '.new', 'w').write(json.dumps(i, sort_keys=True)); os.chmod(IDX + '.new', 0o644); os.replace(IDX + '.new', IDX)
def disk(): return [f'{t}/{f}' for t in TOPS for f in sorted(os.listdir(f'{M}/{t}')) if os.path.isfile(f'{M}/{t}/{f}') and not f.startswith('.')] 
def readback(k, sink):
    h, n = hashlib.sha256(), [0]
    def take(b): h.update(b); n[0] += len(b); sink and sink(b)
    st, _, b = call('GET', f'/{BUCKET}/{k}', sink=take); return st, n[0], h.hexdigest()
def tries(f, *a):
    for n in range(4):
        try: return f(*a)
        except (OSError, http.client.HTTPException) as e:
            if n == 3: return a[0], None, type(e).__name__
            time.sleep(3 * (n + 1))
class Slow:
    '''12 MB/s for one file at most: the customers' sites are on the same machine'''
    def __init__(self, f): self.f, self.t, self.n = f, time.time(), 0
    def read(self, n=65536):
        b = self.f.read(min(n if n and n > 0 else 65536, 262144)); self.n += len(b); ahead = self.n / 12e6 - (time.time() - self.t)
        if ahead > .02: time.sleep(ahead)
        return b
def up1(k):
    p = f'{M}/{k}'; n, h = os.path.getsize(p), sha(p)
    with open(p, 'rb') as f: st, _, b = call('PUT', f'/{BUCKET}/{k}', body=Slow(f), size=n)
    if st != 200: return k, None, f'PUT {st}'
    st, n2, h2 = readback(k, None)
    return (k, [n, h], '') if (st, n2, h2) == (200, n, h) else (k, None, f'copy differs ({st}, {n2} of {n})')
def down1(k, want):
    p = f'{M}/{k}'
    with open(p + '.part', 'wb') as f: st, n, h = readback(k, f.write)
    if (st, [n, h]) != (200, want): os.remove(p + '.part'); return k, None, 'differs'
    os.replace(p + '.part', p); return k, want, ''
if __name__ == '__main__':
    os.nice(15); a, idx, bad = sys.argv[1], load(), 0
    if a == 'buckets': st, _, b = call('GET', '/'); print(st, re.findall('<Name>(.*?)<', b.decode()) or re.findall('<Code>(.*?)<', b.decode()))
    elif a == 'make': st, _, b = call('PUT', f'/{BUCKET}', body=b'', size=0, sha=hashlib.sha256(b'').hexdigest()); print(st, re.findall('<Code>(.*?)<', b.decode()))
    elif a == 'ls': L = ls(); print(len(L), 'files on R2,', round(sum(L.values()) / 1e9, 2), 'GB;', len(idx), 'in the list;', sum(L.get(k) != v[0] for k, v in idx.items()), 'listed but missing or different;', len(set(L) - set(idx)), 'not listed')
    elif a == 'up':
        todo = [k for k in disk() if k not in idx or idx[k][0] != os.path.getsize(f'{M}/{k}') or os.path.getmtime(f'{M}/{k}') > os.path.getmtime(IDX)]
        with cf.ThreadPoolExecutor(3) as x:
            for n, r in enumerate(cf.as_completed([x.submit(tries, up1, k) for k in todo])):
                k, v, why = r.result()
                if v: idx[k] = v; (n % 10 == 9) and save(idx)
                else: bad += 1; print('NOT SENT', k, why)
        if todo: save(idx)
        print(f'{len(todo) - bad} sent and proven equal, {bad} not; {len(idx)} files on R2')
    elif a == 'free':
        n = b = 0
        for k in disk():
            p = f'{M}/{k}'
            if k in idx and [os.path.getsize(p), sha(p)] == idx[k]: b += idx[k][0] if os.stat(p).st_nlink == 1 else 0; os.remove(p); n += 1
            else: print('kept', k)
        print(n, 'files off the disk,', round(b / 1e9, 2), 'GB free again')
    elif a == 'down':
        for k, v in idx.items():
            if not os.path.exists(f'{M}/{k}'):
                r = tries(down1, k, v); bad += not r[1]; r[1] or print('NOT BACK', k, r[2])
        print('all files are on the disk again' if not bad else f'{bad} missing')
    elif a == 'drop':
        used = {x for c in json.load(open(ORG + '/catalog.json')) for f in c['formats'] for x in (f['key'], f.get('small')) if x}
        gone = [k for k in idx if k not in used]
        if len(gone) > 40 and '--yes' not in sys.argv: raise SystemExit(f'{len(gone)} files would go: look first, then add --yes')
        for k in gone: idx.pop(k)
        save(idx)
        for k in gone: call('DELETE', f'/{BUCKET}/{k}'); print('gone', k)
    sys.exit(1 if bad else 0)
