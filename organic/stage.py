#!/usr/bin/env python3
"""Turns cards into files + picture strips + measurements. Runs on the PC (side pc: sources on D:) and on the main box (side box: our
sample films, hard-linked, no copy). Quiet: lowest priority, 2 threads, one file at a time, finished items are skipped.
   python stage.py pc cards.json OUT        |        python3 stage.py box cards.json OUT"""
import json, os, shutil, subprocess, sys, io, re
from PIL import Image, ImageDraw, ImageFont
side, cards, out = sys.argv[1:4]; HB = os.path.dirname(os.path.abspath(__file__)) + '/box'
if os.name == 'nt' and os.path.exists('D:/lucid-ops/opsbin/GAME_ON'): sys.exit('GAME_ON: somebody plays on this PC, nothing is computed here')
NW = dict(creationflags=0x08000000 | 0x00000040) if os.name == 'nt' else {}
if os.name != 'nt': os.nice(19)
for d in ('files', 'small', 'strips', 'meta'): os.makedirs(f'{out}/{d}', exist_ok=True)
def run(a, **k): return subprocess.run(a, capture_output=True, **NW, **k)
def probe(f):
    r = run(['ffprobe', '-v', 'error', '-show_entries', 'stream=codec_type,width,height:format=duration', '-of', 'json', f]); j = json.loads(r.stdout or b'{}')
    v = next((s for s in j.get('streams', []) if s.get('width')), {}); return v.get('width', 0), v.get('height', 0), float(j.get('format', {}).get('duration') or 0)
def shape(w, h):
    r = w / h; return min((('9:16', 9/16), ('4:5', .8), ('1:1', 1), ('16:9', 16/9)), key=lambda x: abs(x[1] - r))[0]
FONT = next((p for p in ('C:/Windows/Fonts/arialbd.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf') if os.path.exists(p)), None)
def font(n): return ImageFont.truetype(FONT, n) if FONT else ImageFont.load_default(n)
def frame(f, t, w):
    r = run(['ffmpeg', '-v', 'error', '-threads', '2', '-ss', f'{t:.2f}', '-i', f, '-frames:v', '1', '-vf', f'scale={w}:-2', '-f', 'image2pipe', '-c:v', 'mjpeg', '-q:v', '4', '-'])
    return Image.open(io.BytesIO(r.stdout)).convert('RGB') if r.stdout else None
def strip(f, dur, wide, dst):
    n = 12 if dur > 15 else 8 if dur > 5 else 4; w = 236 if wide else 148; cols = 4 if wide else (6 if n == 12 else n)
    ims = []
    for k in range(n):
        t = dur * (k + .5) / n; im = frame(f, t, w)
        if im:
            c = Image.new('RGB', (im.width, im.height + 18), 'white'); c.paste(im, (0, 0)); ImageDraw.Draw(c).text((4, im.height + 1), f'{t:.1f} s', font=font(13), fill='black'); ims.append(c)
    if not ims: return False
    W, Hh = ims[0].size; S = Image.new('RGB', (W * cols + 4 * (cols - 1), Hh * -(-len(ims) // cols)), 'white')
    for k, im in enumerate(ims): S.paste(im, (k % cols * (W + 4), k // cols * Hh))
    q = 72
    while True:
        S.save(dst, quality=q, optimize=True)
        if os.path.getsize(dst) < 110_000 or q < 35: return True
        q -= 8
SERVER = {j['card']['id'] for j in json.load(open(HB + '/jobs.json', encoding='utf8'))} | {c['id'] for c in json.load(open(HB + '/songs.json', encoding='utf8'))} if os.name == 'nt' and os.path.exists(HB + '/songs.json') else set()   # made on the main server
bad = []
for c in json.load(open(cards, encoding='utf8')):
    mf = f'{out}/meta/{c["id"]}.json'
    if os.path.exists(mf) or c['id'] in SERVER: continue
    fm, st, ok = [], None, True
    for sh, src in c['files'].items():
        kind, p = src.split(':', 1)
        if (side == 'pc') != (kind in ('pc', 'r2')): ok = None; break
        if kind == 'boxpub': ok = None; break
        if kind == 'r2': p = os.path.join(os.environ.get('R2_DIR', ''), p)
        if not os.path.exists(p): bad.append(f'{c["id"]}: missing {p}'); ok = False; break
        ext = p.rsplit('.', 1)[-1].lower(); name = f'{c["id"]}_{sh.replace(":", "x")}{c.get("v", "")}'
        if ext in ('webp', 'png', 'jpg') :
            im = Image.open(p); keep = ext == 'png' and im.mode in ('RGBA', 'LA', 'P') and c['kind'] == 'logo'
            dst = f'files/{name}.{"png" if keep else "jpg"}'
            (im.save(f'{out}/{dst}') if keep else im.convert('RGB').save(f'{out}/{dst}', quality=93))
            w, h = im.size; fm.append(dict(shape=shape(w, h), w=w, h=h, mb=round(os.path.getsize(f'{out}/{dst}') / 1e6, 2), key=dst))
            if not st:
                b = Image.new('RGB', im.size, '#dddddd'); a = im.convert('RGBA'); b.paste(a, (0, 0), a); b.thumbnail((700, 700)); st = f'strips/{c["id"]}.jpg'; b.save(f'{out}/{st}', quality=75)
            continue
        dst = f'files/{name}.{ext}'
        if not os.path.exists(f'{out}/{dst}'):
            try: os.link(p, f'{out}/{dst}')
            except OSError: shutil.copyfile(p, f'{out}/{dst}')
        w, h, dur = probe(p); f = dict(shape=shape(w, h) if ext != 'mp3' else 'audio', w=w, h=h, sec=round(dur, 2), mb=round(os.path.getsize(p) / 1e6, 1), key=dst)
        if ext == 'mp3': f['w'] = f['h'] = 0; fm.append(f); continue
        if not dur or not w: bad.append(f'{c["id"]}: unreadable {p}'); ok = False; break
        low = p[:-4] + '_web.mp4'
        if side == 'box':
            if os.path.exists(low): sm = f'small/{name}.mp4'; os.path.exists(f'{out}/{sm}') or os.link(low, f'{out}/{sm}'); f.update(small=sm, smallMb=round(os.path.getsize(low) / 1e6, 1))
        elif f['mb'] > 6:
            sm = f'small/{name}.mp4'; run(['ffmpeg', '-v', 'error', '-y', '-threads', '2', '-i', p, '-vf', "scale='if(gt(iw,ih),1280,720)':-2", '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '25', '-threads', '3', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', f'{out}/{sm}'])
            f.update(small=sm, smallMb=round(os.path.getsize(f'{out}/{sm}') / 1e6, 1))
        fm.append(f)
        if not st and strip(p, dur, w > h, f'{out}/strips/{c["id"]}.jpg'): st = f'strips/{c["id"]}.jpg'
    if ok: json.dump(dict(formats=fm, strip=st), open(mf, 'w')); print('ok', c['id'], flush=True)
print('DONE', len(bad), 'bad'); print('\n'.join(bad))
