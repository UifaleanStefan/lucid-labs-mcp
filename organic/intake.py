#!/usr/bin/env python3
"""Called every 15 minutes by the hidden sync task: does nothing unless the IN folder, the approvals or the withdrawals changed."""
import glob, hashlib, os, subprocess, sys
H = os.path.dirname(os.path.abspath(__file__)); IN = 'D:/lucid-ops/mcp-team/organic-in'
if os.path.exists('D:/lucid-ops/opsbin/GAME_ON'): sys.exit()   # somebody plays on this PC: later
L = sorted(f'{f}|{os.path.getsize(f)}|{int(os.path.getmtime(f))}' for f in glob.glob(IN + '/**/*.*', recursive=True) + glob.glob(H + '/approved.json') + glob.glob(H + '/withdrawn.json') if 'WAITING' not in f)
now = hashlib.sha1('\n'.join(L).encode()).hexdigest(); mark = H + '/stage/.intake'; old = open(mark).read() if os.path.exists(mark) else ''
if now == old: sys.exit()
NW = dict(creationflags=0x08000000 | 0x00004000) if os.name == 'nt' else {}
env = dict(os.environ, PYTHONUTF8='1', PATH='C:\\Program Files\\Git\\usr\\bin;C:\\Program Files\\Git\\bin;' + os.environ['PATH'])
for a in ([sys.executable, 'cards.py'], [sys.executable, 'stage.py', 'pc', 'cards.json', 'stage'], ['C:/Program Files/Git/bin/sh.exe', 'push.sh']):
    r = subprocess.run(a, cwd=H, env=env, capture_output=True, text=True, encoding='utf8', errors='replace', **NW)
    if r.returncode: print('organic intake failed at', a[1], (r.stderr or r.stdout)[-300:]); sys.exit(1)
open(mark, 'w').write(now); print('organic intake:', r.stdout.strip().splitlines()[-1][:200])
