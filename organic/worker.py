#!/usr/bin/env python3
"""Builds the posts asked for with make_post, one at a time for both servers together. On the second server only while no paid film needs it;
on the main server (WHERE=main) also on busy days: it stands still while the load is over MAX_LOAD or free memory under MIN_FREE_GB.
Asks the MCP server for work (requests signed with ORGANIC_LINK_SECRET), fetches the parts over our own ending links, sends the result back.
   env: ORGANIC_LINK_SECRET, BASE, MIN_FREE_GB (20), MIN_IDLE (12 %), FONTS, YUNET, WHERE, MAX_LOAD, THREADS (3)"""
import base64, hashlib, hmac, io, json, math, os, re, shutil, signal, subprocess, time, urllib.request, zipfile
import cv2, numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter
os.nice(19); MAIN = os.environ.get('WHERE') == 'main'; TH = os.environ.get('THREADS', '3'); cv2.setNumThreads(int(TH))
BASE = os.environ.get('BASE', 'https://mcp.159.195.252.107.nip.io'); KEY = os.environ['ORGANIC_LINK_SECRET'].encode()
W0 = '/work'; FD = os.environ.get('FONTS', '/fonts'); FPS = 30
SIZE = {'9:16': (1080, 1920), '4:5': (1080, 1350), '1:1': (1080, 1080), '16:9': (1920, 1080)}
CREAM, INK, GOLD = (252, 246, 236), (43, 29, 20), (201, 154, 75)

def call(path, data=b'', ctype='application/json', timeout=900):
    ts = str(int(time.time() * 1000)); no = os.urandom(12).hex()
    sig = base64.urlsafe_b64encode(hmac.new(KEY, f'worker|POST|{path}|{ts}|{no}'.encode(), hashlib.sha256).digest()).decode().rstrip('=')[:32]
    r = urllib.request.Request(BASE + path, data=data, method='POST', headers={'x-ts': ts, 'x-nonce': no, 'x-sig': sig, 'content-type': ctype, 'user-agent': 'LucidOrganicWorker/1.0'})
    return json.loads(urllib.request.urlopen(r, timeout=timeout).read() or b'{}')
def send(path, f):
    ts = str(int(time.time() * 1000)); no = os.urandom(12).hex()
    sig = base64.urlsafe_b64encode(hmac.new(KEY, f'worker|POST|{path}|{ts}|{no}'.encode(), hashlib.sha256).digest()).decode().rstrip('=')[:32]
    with open(f, 'rb') as h:
        r = urllib.request.Request(BASE + path, data=h, method='POST', headers={'x-ts': ts, 'x-nonce': no, 'x-sig': sig, 'content-type': 'application/octet-stream', 'content-length': str(os.path.getsize(f)), 'user-agent': 'LucidOrganicWorker/1.0'})
        urllib.request.urlopen(r, timeout=900).read()
def cpu():
    v = [int(x) for x in open('/proc/stat').readline().split()[1:9]]; return v[3] + v[4], sum(v)
def busy():
    '''main server only: a reason to stand still, or None'''
    load = float(open('/proc/loadavg').read().split()[0]); free = int(next(l for l in open('/proc/meminfo') if l.startswith('MemAvailable')).split()[1]) / 1048576
    if load > float(os.environ.get('MAX_LOAD', 16)): return f'load {load:.0f}'
    if free < float(os.environ.get('MIN_FREE_GB', 16)): return f'memory {free:.0f} GB'
def quiet():
    """None = go. The paid films' machines have 16 times our share anyway; we also wait until some processors stand idle (12 %), so nothing is taken from a paid film."""
    if MAIN: return busy()
    m = {l.split(':')[0]: int(l.split()[1]) for l in open('/proc/meminfo')}; free = m['MemAvailable'] / 1048576
    if free < float(os.environ.get('MIN_FREE_GB', 20)) + 3: return f'memory {free:.0f} GB'
    a = cpu(); time.sleep(8); b = cpu(); idle = 100 * (b[0] - a[0]) / max(1, b[1] - a[1])
    if idle < float(os.environ.get('MIN_IDLE', 12)): return f'processors only {idle:.0f} % free'
def run(a):
    p = subprocess.Popen(a, stdout=subprocess.PIPE, stderr=subprocess.PIPE); still = False
    while True:
        try: out, err = p.communicate(timeout=5); break
        except subprocess.TimeoutExpired:
            b = busy() if MAIN else None
            if b and not still: p.send_signal(signal.SIGSTOP); still = True; print('standing still:', b, flush=True)
            elif still and not b: p.send_signal(signal.SIGCONT); still = False; print('going on', flush=True)
    if p.returncode: raise RuntimeError(f'{a[0]}: {err.decode(errors="replace")[:400]}')
    return out
def fetch(url, dst):
    with urllib.request.urlopen(urllib.request.Request(url, headers={'user-agent': 'LucidOrganicWorker/1.0'}), timeout=600) as r, open(dst, 'wb') as o: shutil.copyfileobj(r, o)
def probe(f):
    j = json.loads(run(['ffprobe', '-v', 'error', '-show_entries', 'stream=codec_type,width,height:format=duration', '-of', 'json', f])); v = next((s for s in j['streams'] if s.get('width')), {})
    return v.get('width', 0), v.get('height', 0), any(s['codec_type'] == 'audio' for s in j['streams'])

# ── keeping heads in the picture ──
_det = None
def faces(im):
    global _det
    h, w = im.shape[:2]; k = 640 / max(w, h); s = cv2.resize(im, (int(w * k), int(h * k)))
    if _det is None: _det = cv2.FaceDetectorYN.create(os.environ.get('YUNET', '/fonts/yunet.onnx'), '', (320, 320), 0.55, 0.3, 50)
    _det.setInputSize((s.shape[1], s.shape[0])); r = _det.detect(s)[1]
    return [] if r is None else [(f[0] / k, f[1] / k, f[2] / k, f[3] / k) for f in r if f[2] * f[3] > 200]
def window(frames, W, H, focus=None, m=1.0):
    """x / y of the crop that keeps every face (with hair and chin) and otherwise the busiest part; None = a crop would cut a face"""
    h, w = frames[0].shape[:2]; r = W / H; cw, ch = (min(w, round(h * r)), h) if w / h > r else (w, min(h, round(w / r)))
    if cw >= w - 4 and ch >= h - 4: return 0, 0, w, h
    if focus: x = {'left': 0, 'center': (w - cw) // 2, 'right': w - cw}[focus]; return x // 2 * 2, max(0, (h - ch) // 3) // 2 * 2, cw // 2 * 2, ch // 2 * 2
    L = R = T = B = None; big = 0
    for im in frames:
        fs = faces(im); big = max([big] + [f[2] for f in fs])
        for x, y, fw, fh in fs:
            if fw < big * .3: continue        # tiny people far behind don't decide
            a, b, c, d = x - fw * .45 * m, x + fw * (1 + .45 * m), y - fh * .6 * m, y + fh * (1 + .35 * m)
            L = a if L is None else min(L, a); R = b if R is None else max(R, b); T = c if T is None else min(T, c); B = d if B is None else max(B, d)
    if L is not None:
        L, R, T, B = max(0, L), min(w, R), max(0, T), min(h, B)
        if R - L > cw or B - T > ch: return window(frames, W, H, None, .3) if m > .5 else None
        cx, cy = (L + R) / 2, (T + B) / 2
    else:
        e = sum(cv2.GaussianBlur(np.abs(cv2.Laplacian(cv2.cvtColor(cv2.resize(i, (320, max(2, 320 * h // w))), cv2.COLOR_BGR2GRAY), cv2.CV_32F)), (0, 0), 6) for i in frames)
        gx, gy = np.arange(e.shape[1]), np.arange(e.shape[0]); t = e.sum() or 1
        cx, cy = (e.sum(0) * gx).sum() / t * w / 320, (e.sum(1) * gy).sum() / t * h / e.shape[0]
    x, y = min(max(cx - cw / 2, 0), w - cw), min(max(cy - ch / 2, 0), h - ch)
    if L is not None: x, y = min(max(x, R - cw), L), min(max(y, B - ch), T)
    return int(x) // 2 * 2, int(y) // 2 * 2, cw // 2 * 2, ch // 2 * 2
def frame_for(frames, W, H, focus):
    """(crop, True) fills the post; (crop, False) = the biggest part that keeps every face, to stand on a soft background"""
    a = window(frames, W, H, focus)
    if a: return a, True
    for r in ((4, 5), (1, 1), (4, 3)):
        if r[0] / r[1] > W / H:
            a = window(frames, r[0] * 100, r[1] * 100)
            if a: return a, False
    return None, False
def grab(f, ts):
    out = []
    for t in ts:
        r = subprocess.run(['ffmpeg', '-v', 'error', '-threads', '2', '-ss', f'{t:.2f}', '-i', f, '-frames:v', '1', '-f', 'image2pipe', '-c:v', 'bmp', '-'], capture_output=True).stdout
        if r: out.append(cv2.imdecode(np.frombuffer(r, np.uint8), 1))
    return out

# ── words ──
def font(n, bold=True):
    f = ImageFont.truetype(f'{FD}/EBGaramond.ttf', n)
    try: f.set_variation_by_axes([700 if bold else 500])
    except Exception: pass
    return f
_cm = None
def check_glyphs(t):
    """every letter must exist in our font: a missing one would come out as an empty box"""
    global _cm
    if _cm is None:
        from fontTools.ttLib import TTFont
        _cm = set(TTFont(f'{FD}/EBGaramond.ttf').getBestCmap())
    miss = sorted({c for c in t if ord(c) not in _cm and not c.isspace()})
    if miss: raise ValueError(f'our font has no «{"".join(miss)}» (emoji and symbols belong in the caption, not on the picture)')
def wrap(d, t, f, w):
    best = None; ws = t.split()
    for n in range(1, 6):                       # as few lines as possible, then as even as possible
        lines, cur = [], ''
        lim = w if n == 1 else None
        lo, hi = 0, w
        for _ in range(12):
            mid = (lo + hi) / 2; L, c = [], ''
            for x in ws:
                q = (c + ' ' + x).strip()
                if d.textlength(q, font=f) <= mid or not c: c = q
                else: L.append(c); c = x
            L.append(c)
            if len(L) <= n and max(d.textlength(x, font=f) for x in L) <= mid + 1: hi = mid; best = L
            else: lo = mid
        if best: return best
    return None
def words(W, H, t, place, seen=()):
    """words on a clear picture; seen = the finished pictures below them: words never stand on a face, they move to the next free place"""
    if seen:
        F = [f for im in seen for f in faces(cv2.cvtColor(np.array(im.convert('RGB')), cv2.COLOR_RGB2BGR))]; best = None
        for pl in [place or 'bottom'] + [x for x in ('top', 'bottom', 'middle') if x != (place or 'bottom')]:
            im = words(W, H, t, pl); b = im.getchannel('A').point(lambda v: 255 if v > 150 else 0).getbbox()
            hit = sum(max(0, min(b[2], x + w) - max(b[0], x)) * max(0, min(b[3], y + h * 1.05) - max(b[1], y - h * .1)) / (w * h) for x, y, w, h in F) / len(seen)
            if hit < .06: return im
            if best is None or hit < best[0] - .02: best = (hit, im)
        return best[1]
    check_glyphs(t)
    im = Image.new('RGBA', (W, H)); d = ImageDraw.Draw(im); n = int(min(W, H) * (.088 if len(t) < 45 else .07 if len(t) < 90 else .056)); room = int(W * .84)
    while True:
        f = font(n); L = wrap(d, t, f, room)
        if L and len(L) * n * 1.12 < H * .34: break
        n = int(n * .93)
        if n < 26: raise ValueError(f'too much text for one picture: «{t[:50]}»')
    lh = int(n * 1.12); bh = lh * len(L)
    # phones cover the top 12 % and the bottom 22 % of a vertical post with their own buttons
    top = int(H * (.13 if H > W * 1.5 else .06)); bot = int(H * (.76 if H > W * 1.5 else .92)) - bh
    y = {'top': top, 'middle': (H - bh) // 2, 'bottom': bot}[place or 'bottom']
    sh = Image.new('L', (W, H)); s = ImageDraw.Draw(sh)
    for k, x in enumerate(L): s.text((W / 2, y + k * lh), x, font=f, fill=255, anchor='ma', stroke_width=max(3, n // 14))
    glow = sh.filter(ImageFilter.GaussianBlur(n * .28)).point(lambda v: min(255, int(v * 1.7))); im.paste((18, 11, 7, 255), (0, 0), glow.point(lambda v: int(v * .78)))
    for k, x in enumerate(L): d.text((W / 2, y + k * lh), x, font=f, fill=CREAM + (255,), anchor='ma')
    return im
def end_card(W, H, c, brand):
    for t in (c['line'], c.get('small') or ''): check_glyphs(t)
    im = Image.new('RGB', (W, H), CREAM); d = ImageDraw.Draw(im); m = min(W, H); n = int(m * .095)
    while not (L := wrap(d, c['line'], font(n), int(W * .8))) or len(L) > 4: n = int(n * .92)
    f = font(n); lh = int(n * 1.14); y = H // 2 - lh * len(L) // 2 - int(m * .06)
    for k, x in enumerate(L): d.text((W / 2, y + k * lh), x, font=f, fill=INK, anchor='ma')
    y += lh * len(L) + int(m * .04); d.line([(W / 2 - m * .07, y), (W / 2 + m * .07, y)], fill=GOLD, width=max(3, m // 270)); y += int(m * .045)
    if c.get('small'): d.text((W / 2, y), c['small'], font=font(int(m * .048), False), fill=INK, anchor='ma')
    if brand == 'magic':
        lo = Image.open(f'{FD}/lockup.png').convert('RGBA'); w = int(m * .42); lo = lo.resize((w, lo.height * w // lo.width), Image.LANCZOS); im.paste(lo, ((W - w) // 2, H - int(H * (.27 if H > W * 1.5 else .12)) - lo.height // 2), lo)
    return im

def fill(im, W, H, win, full=True):
    """a still, cropped to the window, or whole on a blurred background"""
    if win and full: x, y, w, h = win; return im.crop((x, y, x + w, y + h)).resize((W, H), Image.LANCZOS)
    if win: x, y, w, h = win; im = im.crop((x, y, x + w, y + h))
    k = max(W / im.width, H / im.height); b = im.resize((math.ceil(im.width * k), math.ceil(im.height * k))); b = b.crop(((b.width - W) // 2, (b.height - H) // 2, (b.width - W) // 2 + W, (b.height - H) // 2 + H)).filter(ImageFilter.GaussianBlur(40)).point(lambda v: int(v * .72))
    k = min(W / im.width, H / im.height); s = im.resize((round(im.width * k), round(im.height * k)), Image.LANCZOS); b.paste(s, ((W - s.width) // 2, (H - s.height) // 2)); return b
V = ['-c:v', 'libx264', '-preset', 'medium', '-pix_fmt', 'yuv420p', '-threads', TH]

def carousel(sp, D, W, H):
    out = []
    for n, p in enumerate(sp['parts'], 1):
        src = f'{D}/s{n}'; fetch(p['url'], src)
        im = Image.fromarray(cv2.cvtColor(grab(src, [p['from']])[0], cv2.COLOR_BGR2RGB)) if p['video'] else Image.open(src).convert('RGB')
        same = abs(im.width / im.height - W / H) < .02
        win, full = ((0, 0, im.width, im.height), True) if same else frame_for([cv2.cvtColor(np.array(im), cv2.COLOR_RGB2BGR)], W, H, p.get('focus')) if p['crop'] else (None, False)
        o = fill(im, W, H, win, full)
        if p.get('text'): t = words(W, H, p['text'], p.get('place'), [o]); o.paste(t, (0, 0), t)
        f = f'{D}/slide_{n:02d}.jpg'; o.save(f, quality=94, subsampling=0); out.append(f)
    if sp.get('end_card'): f = f'{D}/slide_{len(out)+1:02d}.jpg'; end_card(W, H, sp['end_card'], sp['brand']).save(f, quality=94, subsampling=0); out.append(f)
    z = f'{D}/{sp["slug"]}.zip'
    with zipfile.ZipFile(z, 'w') as q:
        for f in out: q.write(f, os.path.basename(f))
    k = 230; ims = [Image.open(f) for f in out]; h = k * H // W; c = 5 if len(ims) > 4 else len(ims); S = Image.new('RGB', (c * (k + 4), -(-len(ims) // c) * (h + 4)), 'white')
    for i, x in enumerate(ims): S.paste(x.resize((k, h), Image.LANCZOS), (i % c * (k + 4), i // c * (h + 4)))
    st = f'{D}/{sp["slug"]}_strip.jpg'; S.save(st, quality=80); return [z] + out + [st], ''

def video(sp, D, W, H):
    segs, note, t0 = [], [], 0.0
    for n, p in enumerate(sp['parts'], 1):
        src = f'{D}/s{n}'; fetch(p['url'], src); seg = f'{D}/seg{n}.mp4'
        if p['video'] and 'to' in p:
            a, b = p['from'], p['to']; dur = round((b - a) * FPS) / FPS; w, h, snd = probe(src)
            same = abs(w / h - W / H) < .02
            win, full = ((0, 0, w, h), True) if same else frame_for(grab(src, [a + (b - a) * k / 8 + .05 for k in range(8)]), W, H, p.get('focus')) if p['crop'] else (None, False)
            if win and full: vf = f'[0:v]crop={win[2]}:{win[3]}:{win[0]}:{win[1]},scale={W}:{H}:flags=lanczos,setsar=1,fps={FPS}[v0]'
            else:
                pre = f'crop={win[2]}:{win[3]}:{win[0]}:{win[1]},' if win else ''; vf = f'[0:v]{pre}split[a][b];[a]scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H},gblur=sigma=28,eq=brightness=-0.12[bg];[b]scale={W}:{H}:force_original_aspect_ratio=decrease:flags=lanczos[fg];[bg][fg]overlay=(W-w)/2:(H-h)/2,setsar=1,fps={FPS}[v0]'
                if not same and p['crop']: note.append(f'part {n}: a full crop would cut a face, so the picture stands on a soft background; for a full picture choose other seconds or another scene')
            inp = ['-ss', f'{a:.3f}', '-t', f'{dur:.3f}', '-i', src]
            seen = [fill(Image.fromarray(cv2.cvtColor(g, cv2.COLOR_BGR2RGB)), W, H, win, full) for g in grab(src, [a + (b - a) * k for k in (.1, .4, .65, .9)])] if p.get('text') else []
        else:
            dur = round(p['dur'] * FPS) / FPS; im = Image.fromarray(cv2.cvtColor(grab(src, [p['from']])[0], cv2.COLOR_BGR2RGB)) if p['video'] else Image.open(src).convert('RGB')
            same = abs(im.width / im.height - W / H) < .02; win, full = ((0, 0, im.width, im.height), True) if same else frame_for([cv2.cvtColor(np.array(im), cv2.COLOR_RGB2BGR)], W, H, p.get('focus')) if p['crop'] else (None, False)
            seen = [fill(im, W, H, win, full)]; seen[0].save(f'{D}/st{n}.png'); snd = False; inp = ['-loop', '1', '-t', f'{dur:.3f}', '-r', str(FPS), '-i', f'{D}/st{n}.png']; vf = f'[0:v]setsar=1,fps={FPS}[v0]'
        nxt = 1; last = 'v0'; inp2 = []
        if not snd: inp2 += ['-f', 'lavfi', '-t', f'{dur:.3f}', '-i', 'anullsrc=r=48000:cl=stereo']; au = '1:a'; nxt = 2
        else: au = '0:a'
        if p.get('text'):
            words(W, H, p['text'], p.get('place'), seen).save(f'{D}/t{n}.png'); inp2 += ['-loop', '1', '-t', f'{dur:.3f}', '-r', str(FPS), '-i', f'{D}/t{n}.png']
            vf += f';[{nxt}:v]format=rgba,fade=in:st=0.1:d=0.32:alpha=1[tx];[v0][tx]overlay=0:0:shortest=1[v1]'; last = 'v1'
        fo = max(0, dur - .06)
        run(['ffmpeg', '-v', 'error', '-y', *inp, *inp2, '-filter_complex', f'{vf};[{au}]aresample=48000,aformat=channel_layouts=stereo,apad,atrim=0:{dur:.3f},afade=in:d=0.05,afade=out:st={fo:.3f}:d=0.06[a]', '-map', f'[{last}]', '-map', '[a]', '-t', f'{dur:.3f}', *V, '-crf', '17', '-c:a', 'pcm_s16le', '-f', 'mov', seg])
        segs.append(seg); t0 += dur
    if sp.get('end_card'):
        end_card(W, H, sp['end_card'], sp['brand']).save(f'{D}/end.png'); seg = f'{D}/segend.mp4'
        run(['ffmpeg', '-v', 'error', '-y', '-loop', '1', '-t', '2.8', '-r', str(FPS), '-i', f'{D}/end.png', '-f', 'lavfi', '-t', '2.8', '-i', 'anullsrc=r=48000:cl=stereo', '-vf', 'fade=in:d=0.32:color=0xFCF6EC,setsar=1', *V, '-crf', '17', '-c:a', 'pcm_s16le', '-f', 'mov', seg]); segs.append(seg); t0 += 2.8
    open(f'{D}/l.txt', 'w').write(''.join(f"file '{s}'\n" for s in segs)); run(['ffmpeg', '-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', f'{D}/l.txt', '-c', 'copy', f'{D}/all.mov'])
    inp, vf, last, k = ['-i', f'{D}/all.mov'], '', '0:v', 1
    for i, t in enumerate(sp.get('texts') or []):
        a, b = min(t.get('from') or 0, t0 - .5), min(t.get('to') or t0, t0); words(W, H, t['text'], t.get('place'), [Image.fromarray(cv2.cvtColor(g, cv2.COLOR_BGR2RGB)) for g in grab(f'{D}/all.mov', [a + (b - a) * k for k in (.05, .25, .5, .75, .95)])]).save(f'{D}/o{i}.png')
        inp += ['-loop', '1', '-t', f'{t0:.3f}', '-r', str(FPS), '-i', f'{D}/o{i}.png']; vf += f"[{k}:v]format=rgba,fade=in:st={a:.2f}:d=0.32:alpha=1,fade=out:st={max(a, b-.2):.2f}:d=0.2:alpha=1[x{i}];[{last}][x{i}]overlay=0:0:shortest=1[w{i}];"; last = f'w{i}'; k += 1
    if sp['sound'] == 'music':
        fetch(sp['music_url'], f'{D}/music'); inp += ['-i', f'{D}/music']; af = f'[{k}:a]aresample=48000,aformat=channel_layouts=stereo,atrim=0:{t0:.3f},apad,atrim=0:{t0:.3f}'
    elif sp['sound'] == 'none': af = f'[0:a]volume=0'
    else: af = '[0:a]anull'
    if sp['sound'] == 'original':                # scenes without sound: levelling pure silence would break the sound track
        m = re.search(r'max_volume: (-?[\d.]+)', subprocess.run(['ffmpeg', '-i', f'{D}/all.mov', '-vn', '-af', 'volumedetect', '-f', 'null', '-'], capture_output=True).stderr.decode(errors='replace'))
        if not m or float(m[1]) < -55: sp['sound'] = 'none'; af = '[0:a]volume=0'; note.append('these scenes have no sound of their own: choose one of our musics')
    if sp['sound'] != 'none': af += f',loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000,afade=out:st={max(0, t0-1.2):.2f}:d=1.2'
    out = f'{D}/{sp["slug"]}.mp4'
    run(['ffmpeg', '-v', 'error', '-y', *inp, '-filter_complex', f'{vf}[{last}]null[v];{af}[a]', '-map', '[v]', '-map', '[a]', '-t', f'{t0:.3f}', *V, '-crf', '19', '-maxrate', '14M', '-bufsize', '24M', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', out])
    # look at the finished file, not at the plan
    n = 12; w = 150 if H > W else 230; ims = []
    for i in range(n):
        g = grab(out, [t0 * (i + .5) / n])
        if g: x = Image.fromarray(cv2.cvtColor(g[0], cv2.COLOR_BGR2RGB)); x.thumbnail((w, 999)); ims.append(x)
    if len(ims) < n - 1: raise RuntimeError('the finished file could not be read back')
    c = 6 if H > W else 4; S = Image.new('RGB', (c * (w + 4), -(-len(ims) // c) * (ims[0].height + 4)), 'white')
    for i, x in enumerate(ims): S.paste(x, (i % c * (w + 4), i // c * (x.height + 4)))
    st = f'{D}/{sp["slug"]}_strip.jpg'; S.save(st, quality=80); return [out, st], f'{t0:.1f} s, {os.path.getsize(out)/1e6:.0f} MB. ' + ' '.join(note)

def job(j):
    sp = j['spec']; D = f'{W0}/{j["job"]}'; shutil.rmtree(D, ignore_errors=True); os.makedirs(D); sp['slug'] = re.sub(r'[^a-z0-9]+', '-', sp['name'].lower()).strip('-')[:40] or 'post'
    try:
        files, note = (carousel if sp['kind'] == 'carousel' else video)(sp, D, *SIZE[sp['shape']])
        for f in files: send(f'/organic/worker/file/{j["job"]}/{os.path.basename(f)}', f)
        call(f'/organic/worker/done/{j["job"]}', json.dumps({'ok': True, 'files': [os.path.basename(f) for f in files], 'note': note}).encode())
    except Exception as e:
        print('FAILED', j['job'], repr(e)[:400], flush=True); call(f'/organic/worker/done/{j["job"]}', json.dumps({'ok': False, 'note': str(e)[:300] if isinstance(e, ValueError) else 'building failed; try fewer parts or ask main'}).encode())
    finally: shutil.rmtree(D, ignore_errors=True)
if __name__ == '__main__':
    print('worker up', flush=True); last = ''
    while True:
        try:
            b = quiet()
            if b: 
                if b[:4] != last[:4]: print('waiting:', b, flush=True); last = b
                time.sleep(15); continue
            last = ''; j = call('/organic/worker/next', json.dumps({'where': 'main' if MAIN else 'second'}).encode())
            if j.get('job'): t = time.time(); print('start', j['job'], flush=True); job(j); print('end', j['job'], f'{time.time()-t:.0f}s', flush=True)
            else: time.sleep(20)
        except Exception as e: print('ERR', repr(e)[:200], flush=True); time.sleep(60)
