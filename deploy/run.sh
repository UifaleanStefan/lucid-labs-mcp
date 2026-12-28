#!/bin/sh
# Runs ON THE BOX as root: build the image from /opt/lucid-mcp/src and (re)start the container behind coolify-proxy
# (Traefik) at https://mcp.159.195.252.107.nip.io/mcp with a Let's Encrypt certificate.
set -eu
cd /opt/lucid-mcp
# run.sh            build and start        run.sh back            start the version before this one (LAST_GOOD)
if [ "${1:-}" = back ]; then TAG=$(cat LAST_GOOD); echo "back to $TAG"; else
  NOW=$(docker inspect -f '{{.Config.Image}}' lucid-mcp 2>/dev/null || true)
  TAG=lucid-mcp:$(date -u +%Y%m%d%H%M%S)
  docker build -q -t "$TAG" -t lucid-mcp:latest src >/dev/null   # a failed build stops here: the running server is not touched
  KEEP=lucid-mcp:good-$(date -u +%Y%m%d%H%M%S)   # the disk cleaner may have removed the running image: then LAST_GOOD stays as it was
  if [ -n "$NOW" ] && docker tag "$(docker inspect -f '{{.Image}}' lucid-mcp)" "$KEEP" 2>/dev/null; then echo "$KEEP" > LAST_GOOD; fi
fi
# posting material: catalogue + files are read-only for the server; only results/ is writable. The link secret is made once, on the box.
mkdir -p media/clips results; chown 1000:1000 results
grep -q '^ORGANIC_LINK_SECRET=' .env || { umask 077; echo "ORGANIC_LINK_SECRET=$(head -c 48 /dev/urandom | base64 | tr -dc 'A-Za-z0-9' | head -c 48)" >> .env; }
grep -q '^MEDIA_R2_BUCKET=' .env || echo 'MEDIA_R2_BUCKET=lucid-post-media' >> .env   # posting files on R2 (r2.py); MEDIA_R2_OFF=1 = use the disk
docker rm -f lucid-mcp >/dev/null 2>&1 || true
H='mcp.159.195.252.107.nip.io'
docker run -d --name lucid-mcp --restart unless-stopped --network coolify \
  --env-file /opt/lucid-mcp/.env --env-file /opt/lucid-mcp/secrets.env \
  -v /opt/lucid-mcp/data:/data:ro \
  -v /opt/lucid-mcp/media:/media:ro \
  -v /opt/santa-out/reactions:/media/clips:ro \
  -v /opt/lucid-mcp/results:/results \
  --memory 768m --cpus 1.5 \
  -l traefik.enable=true \
  -l traefik.docker.network=coolify \
  -l "traefik.http.routers.lucid-mcp-http.rule=Host(\`$H\`)" \
  -l traefik.http.routers.lucid-mcp-http.entryPoints=http \
  -l traefik.http.routers.lucid-mcp-http.middlewares=lucid-mcp-https \
  -l traefik.http.middlewares.lucid-mcp-https.redirectscheme.scheme=https \
  -l traefik.http.middlewares.lucid-mcp-https.redirectscheme.permanent=true \
  -l "traefik.http.routers.lucid-mcp.rule=Host(\`$H\`)" \
  -l traefik.http.routers.lucid-mcp.entryPoints=https \
  -l traefik.http.routers.lucid-mcp.tls=true \
  -l traefik.http.routers.lucid-mcp.tls.certresolver=letsencrypt \
  -l traefik.http.routers.lucid-mcp.service=lucid-mcp \
  -l traefik.http.services.lucid-mcp.loadbalancer.server.port=3000 \
  "$TAG" >/dev/null
i=0; while [ "$(docker inspect -f '{{.State.Health.Status}}' lucid-mcp 2>/dev/null)" != healthy ] && [ $i -lt 45 ]; do sleep 2; i=$((i+1)); done
docker ps --filter name=^lucid-mcp$ --format '{{.Names}} {{.Image}} {{.Status}}'
docker logs --tail 5 lucid-mcp
