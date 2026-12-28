#!/bin/sh
# Runs ON THE SECOND SERVER: (re)start the post builder. Customers first: 3 processors at most, lowest share, 6 GB, never when under 20 GB are free.
cp -n "/opt/santa-packs/ro/D:/lucid-ops/santa/v6/map/data/fonts/EBGaramond[wght].ttf" /root/organic/fonts/EBGaramond.ttf
cp -n /root/hero-eye/yunet.onnx /root/organic/fonts/yunet.onnx
docker rm -f organic-worker >/dev/null 2>&1
docker run -d --name organic-worker --restart unless-stopped --cpus 3 --cpu-shares 64 --memory 6g --env-file /root/organic/worker.env -v /root/organic/app:/app-o:ro -v /root/organic/fonts:/fonts:ro -v /root/organic/work:/work --no-healthcheck --log-opt max-size=5m --entrypoint python3 santa-render:607d71b -u /app-o/worker.py
