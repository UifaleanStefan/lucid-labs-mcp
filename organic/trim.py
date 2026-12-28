#!/usr/bin/env python3
"""Cuts clips to their good seconds before they get a card (cards_hero.py names them). From second 0: no new encoding, only shortened."""
import json, os, subprocess, sys
H = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, H); import cards_hero as c
if os.name == 'nt' and os.path.exists('D:/lucid-ops/opsbin/GAME_ON'): sys.exit('GAME_ON: somebody plays on this PC, nothing is computed here')
NW = dict(creationflags=0x08004000) if os.name == 'nt' else {}; R = c.ranges(); os.makedirs(H + '/src/trim', exist_ok=True); bad = 0
for card in json.load(open(H + '/cards.json', encoding='utf8')):
    f = next(iter(card['files'].values()))[3:]
    if '/src/trim/' not in f or os.path.exists(f): continue
    k = os.path.basename(f)[:-4]; r = R[k]; s = f"{c.H}{c.CL[k.split('-')[0]][1]}/clips/{k.split('-', 1)[1]}.mp4"
    enc = ['-c', 'copy'] if r['a'] == 0 else ['-c:v', 'libx264', '-preset', 'fast', '-crf', '15', '-pix_fmt', 'yuv420p', '-threads', '3', '-c:a', 'aac', '-b:a', '192k']
    x = subprocess.run(['ffmpeg', '-v', 'error', '-y', *([] if r['a'] == 0 else ['-ss', str(r['a'])]), '-i', s, '-t', f"{r['b'] - r['a'] - .02:.2f}", *enc, '-movflags', '+faststart', f + '.part.mp4'], capture_output=True, **NW)
    if x.returncode: bad += 1; print('BAD', k, x.stderr.decode()[-120:])
    else: os.replace(f + '.part.mp4', f)
print('trim done,', bad, 'bad')
