#!/bin/sh
# Runs ON THE MAIN SERVER: (re)start its post builder. One post at a time, also on busy days: 2 cores, 3 GB, nice 19, idle disk;
# it stands still while the load is over 16 or less than 16 GB of memory are free. Stop: docker rm -f organic-worker-main
cd /opt/lucid-mcp; mkdir -p worker/work worker/app worker/fonts
umask 077; grep '^ORGANIC_LINK_SECRET=' .env > worker/worker.env
docker rm -f organic-worker-main >/dev/null 2>&1
docker run -d --name organic-worker-main --restart unless-stopped --cpus 2 --cpu-shares 64 --memory 3g --env-file worker/worker.env -e WHERE=main -e MAX_LOAD=16 -e MIN_FREE_GB=16 -e THREADS=2 \
  -v /opt/lucid-mcp/worker/app:/app-o:ro -v /opt/lucid-mcp/worker/fonts:/fonts:ro -v /opt/lucid-mcp/worker/work:/work --no-healthcheck --log-opt max-size=5m --entrypoint ionice santa-render:607d71b -c 3 nice -n 19 python3 -u /app-o/worker.py
