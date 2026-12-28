#!/usr/bin/env python3
"""Whole scenes of our sample films, in seconds: no title card (blurred picture), no cut or dissolve inside. Runs on the main box in the
render image, one quiet processor:  python3 scenes.py /m  → /m/scenes.json"""
import cv2, glob, json, os, subprocess, sys, numpy as np
os.nice(19); m = sys.argv[1]; out = {}; W, H, F = 144, 256, 5
for f in sorted(glob.glob(m + '/small/film-*_9x16.mp4') + glob.glob(m + '/files/trailer-*_9x16.mp4')):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-threads', '1', '-i', f, '-vf', f'fps={F},scale={W}:{H},format=gray', '-f', 'rawvideo', '-'], capture_output=True).stdout
    a = np.frombuffer(raw, np.uint8).reshape(-1, H, W); sharp = np.array([cv2.Laplacian(x, cv2.CV_32F).var() for x in a]); mid = np.median(sharp)
    d = np.array([0] + [float(np.abs(a[i].astype(int) - a[i - 1]).mean()) for i in range(1, len(a))]); base = np.median(d) or 1
    ok = (sharp > mid * .45) & (d < max(9, base * 4)); s = None; L = []
    for i in range(len(a) + 1):
        if i < len(a) and ok[i]: s = i if s is None else s
        elif s is not None:
            if i - s >= 2 * F + 2: L.append([round(s / F + .3, 1), round(i / F - .4, 1)])
            s = None
    out[os.path.basename(f)[:-9]] = L
json.dump(out, open(m + '/scenes.json', 'w'))
print({k: out[k] for k in list(out)[:1] + ['film-el-life']})
