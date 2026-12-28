"""On the main server, in the render image: trims the clips to their good seconds, then stage.py makes small copies, strips and measures."""
import json, os, subprocess
os.nice(19); J = json.load(open('/w/jobs.json', encoding='utf8')); os.makedirs('/w/trim', exist_ok=True); bad = []
for j in J:
    k = f"{j['k']}-{j['n']}"; s, f = f'/w/src/{k}.mp4', f'/w/trim/{k}.mp4'
    if not os.path.exists(s) or os.path.getsize(s) != j['size']: bad.append(k); print('NO SOURCE', k, flush=True); continue
    if not j['trim'] or os.path.exists(f): continue
    enc = ['-c', 'copy'] if j['a'] == 0 else ['-c:v', 'libx264', '-preset', 'medium', '-crf', '15', '-pix_fmt', 'yuv420p', '-threads', '3', '-an']
    x = subprocess.run(['ffmpeg', '-v', 'error', '-y', *(['-ss', str(j['a'])] if j['a'] else []), '-i', s, '-t', f"{j['b'] - j['a'] - .02:.2f}", *enc, '-movflags', '+faststart', '/w/trim/part.mp4'], capture_output=True)
    if x.returncode: bad.append(k); print('BAD', k, x.stderr.decode()[-150:], flush=True)
    else: os.replace('/w/trim/part.mp4', f)
json.dump([j['card'] for j in J if f"{j['k']}-{j['n']}" not in bad], open('/w/cards.json', 'w', encoding='utf8'), ensure_ascii=False)
print('trim done', len(bad), 'bad', flush=True)
subprocess.run(['python3', '/w/stage.py', 'pc', '/w/cards.json', '/w/out'], check=True)
