#!/usr/bin/env python3
"""cards.json + meta (files measured by stage.py) + transcripts + approvals → catalog.json for the server.
   python organic/build.py META_DIR [META_DIR …] OUT"""
import json, os, sys
H = os.path.dirname(os.path.abspath(__file__)); *metas, out = sys.argv[1:]
J = lambda n, d: json.load(open(f'{H}/{n}', encoding='utf8')) if os.path.exists(f'{H}/{n}') else d
tr, ok = J('transcripts.json', {}), set(J('approved.json', [])); no = set(J('withdrawn.json', []))
sc = J('scenes.json', {})
prev = {c['id']: c for c in J('prev.json', [])}   # what is live now: a card whose new files are still being made keeps its old ones
cat, miss = [], []
for c in J('cards.json', []):
    m = next((json.load(open(f'{d}/{c["id"]}.json')) for d in metas if os.path.exists(f'{d}/{c["id"]}.json')), None)
    if not m and c['id'] in prev: m = prev[c['id']]
    if not m: miss.append(c['id']); continue
    t = tr.get(c.pop('tr') or ''); c.pop('files')
    if t and c['kind'] == 'sample_film': c['spoken'] = dict(lang=c['langs'][0], text=' '.join(f'[{x[0]:.0f}s] {x[2]}' for x in t)[:2600])
    elif t and c['kind'] == 'trailer': c['spoken'] = dict(lang=c['langs'][0], text='The beginning and the last line of the same film.')
    c.update(formats=m['formats'], strip=m['strip'], approved=('*' in ok or c['id'] in ok))
    if c['id'] in sc: c['scenes'] = sc[c['id']]
    if c['id'] in no: c['may'] = 'no'
    cat.append(c)
json.dump(cat, open(out, 'w', encoding='utf8'), ensure_ascii=False)
print(len(cat), 'cards,', len(miss), 'without files', miss[:12])
