#!/usr/bin/env python3
"""The approval list for main: one table (md) + sheets with every strip.  python organic/review.py OUT_DIR"""
import json,os,sys
from PIL import Image,ImageDraw,ImageFont
FT=('C:/Windows/Fonts/arialbd.ttf','C:/Windows/Fonts/arial.ttf') if os.name=='nt' else ('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf','/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf')
H=os.path.dirname(os.path.abspath(__file__));out=sys.argv[1];os.makedirs(out,exist_ok=True)
C=json.load(open(H+'/catalog.json',encoding='utf8'));f=ImageFont.truetype(FT[0],15)
def mid(c):
    p=H+'/stage/'+(c['strip'] or 'x')
    if not os.path.exists(p): p=H+'/stage/box/'+os.path.basename(c['strip'] or 'x')
    return Image.open(p).convert('RGB') if os.path.exists(p) else None
G={}
for c in C: G.setdefault((c['product'],c['kind']),[]).append(c)
ONLY=os.environ.get('ONLY')
if ONLY: C=[c for c in C if not c['approved']]; G={}
if ONLY:
    for c in C: G.setdefault((c['product'],c['tags'][0] if c['product']=='hero' else c['kind']),[]).append(c)
n=int(os.environ.get('FIRST','0'));rows=['# Cards waiting for main’s yes','',f'{len(C)} cards. Pictures: the numbered sheets next to this file.','','| Group | Cards | May be posted | People | Season |','|---|---|---|---|---|']
for (p,k),L in G.items():
    c=L[0];rows.append(f"| {p} · {k} | {len(L)} | {'yes' if c['may']=='yes' else c['condition']} | {c['people']} | {', '.join(sorted({x['season'] for x in L}))} |")
rows+=['','| Card | What it shows |','|---|---|']+[f"| {c['id']} | {c['shows'][:150]} |" for c in C]
open(out+'/CARDS.md','w',encoding='utf8').write('\n'.join(rows))
import textwrap
small=ImageFont.truetype(FT[1],13 if os.name!='nt' else 14)
def one(c):
    i=mid(c)
    if not i: return None
    if i.width>i.height*3:   # a strip of frames: two frames of it are enough on the sheet
        i=i.crop((0,0,i.width//2,i.height))
    i.thumbnail((388,220)); b=Image.new('RGB',(392,290),'white'); b.paste(i,((392-i.width)//2,20)); d=ImageDraw.Draw(b); d.text((3,0),c['id'],font=f,fill='black')
    for n,l in enumerate(textwrap.wrap(c['shows'].replace(' Picture without words.','').replace(' Clean moving scene, no words, no speech,',''),58)[:3]): d.text((3,240+n*16),l,font=small,fill='#222')
    return b
for (p,k),L in G.items():
    ims=[x for x in map(one,L) if x]
    for s in range(0,len(ims),30):   # 30 on a sheet, five in a row
        P=ims[s:s+30];S=Image.new('RGB',(392*5,292*-(-len(P)//5)),'white')
        for q,x in enumerate(P): S.paste(x,(q%5*392,q//5*292))
        n+=1;S.save(f'{out}/{n:02d}-{p}-{k}.jpg',quality=82)
print(n,'sheets',len(C),'cards')
