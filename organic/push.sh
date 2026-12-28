#!/bin/sh
# PC → main box → our R2: new files (quiet: 40 Mbit/s at most), then the catalogue and the kit. Safe to run again and again.
#   sh organic/push.sh          sh organic/push.sh nofiles   (only catalogue + kit)
# The box is only a stop on the way: r2.py sends the files on, reads them back, compares them, then the box copy goes.
set -eu
cd "$(dirname "$0")"; . ../local.env; K="-i ${MCP_BOX_SSH_KEY:-$HOME/.ssh/lucid-box}"; M=$MCP_BOX; R=/opt/lucid-mcp/media
export PYTHONUTF8=1
python films_build.py >/dev/null; python cards.py; python kit.py >/dev/null
FREE=$(ssh $K $M "df -BG --output=avail / | tail -1 | tr -dc 0-9"); [ "$FREE" -gt 200 ] || { echo "main box has only $FREE GB free: stop"; exit 1; }
if [ "${1:-}" != nofiles ]; then
  ssh $K $M "cd $R && mkdir -p files small strips meta && find files small strips -type f -size +0 -printf '%p\n'; python3 -c 'import json; print(*json.load(open(\"/opt/lucid-mcp/data/organic/r2.json\")), sep=chr(10))'" | sort -u > stage/.there
  (cd stage && python - <<'P'
import glob, json
for m in glob.glob('meta/*.json'):
    j = json.load(open(m))
    for f in j['formats']: print(f['key']); f.get('small') and print(f['small'])
    j['strip'] and print(j['strip'])
P
  ) | tr -d '\r' | sort -u > stage/.have
  comm -23 stage/.have stage/.there > stage/.send; echo "$(wc -l < stage/.send) files to send"
  [ -s stage/.send ] && for d in files small strips; do
    grep "^$d/" stage/.send | (cd stage && xargs -r -d '\n' -n 12 sh -c 'scp -q -l 40000 '"$K"' "$@" '"$M:$R/$d/"'' _) || true; done
  ssh $K $M "python3 /opt/lucid-mcp/r2.py up && python3 /opt/lucid-mcp/r2.py free"
fi
mkdir -p boxmeta; ssh $K $M "cd $R/meta && tar cf - ." | tar xf - -C boxmeta
scp -q $K $M:/opt/lucid-mcp/data/organic/catalog.json prev.json || true
python build.py stage/meta boxmeta catalog.json
ssh $K $M "mkdir -p /opt/lucid-mcp/data/organic"
scp -q $K catalog.json kit.json $M:/opt/lucid-mcp/data/organic/
