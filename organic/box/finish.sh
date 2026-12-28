#!/bin/sh
# After run.py: songs, then everything to its place, to R2, catalogue (unapproved cards are seen by the owner key only), sheets.
cd /opt/lucid-mcp/work
while docker ps -q --filter name=mcp-clips | grep -q .; do sleep 5; done
D="docker run --rm --cpus 3 --cpu-shares 64 --memory 3g --no-healthcheck -v /opt/lucid-mcp/work:/w -v /usr/share/fonts/truetype/dejavu:/usr/share/fonts/truetype/dejavu:ro --entrypoint nice santa-render:607d71b -n 19 python3 -u"
$D /w/stage.py pc /w/songs.json /w/out
for d in files small strips meta; do for f in out/$d/*; do [ -f "$f" ] && cp -l "$f" ../media/$d/ 2>/dev/null || true; done; done
rm -rf org/box; cp -r ../media/meta org/box; mkdir -p org/stage; ln -sfn /strips org/stage/strips
python3 org/build.py org/box org/stage/meta org/catalog.json
python3 ../r2.py up && cp org/catalog.json ../data/organic/catalog.json && python3 ../r2.py free | tail -2
rm -rf org/sheets; docker run --rm --cpus 3 --cpu-shares 64 --memory 3g --no-healthcheck -e ONLY=1 -e FIRST=15 -v /opt/lucid-mcp/work:/w -v /opt/lucid-mcp/media/strips:/strips:ro -v /usr/share/fonts/truetype/dejavu:/usr/share/fonts/truetype/dejavu:ro --entrypoint nice santa-render:607d71b -n 19 python3 -u /w/org/review.py /w/org/sheets
echo FINISHED
