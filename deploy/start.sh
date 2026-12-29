#!/usr/bin/env bash
set -euo pipefail

port=${PORT:-10000}
[[ $port =~ ^[1-9][0-9]{0,4}$ ]] && ((port <= 65535)) || exit 1
export ALLOWED_ORIGINS="${RENDER_EXTERNAL_URL:-http://localhost:$port}"
sockets=$(mktemp -d)
export DATABASE_URL="postgresql://workspace@localhost/workspace?host=$sockets"
export REDIS_SOCKET_PATH="$sockets/redis.sock"
export MAX_CONNECTIONS=40 MAX_CONNECTIONS_PER_IP=40 MAX_OPEN_DOCUMENTS=16
export MAX_DOCUMENT_CLIENTS=12 MAX_DOCUMENT_BYTES=524288

# Stop ingress first. Let the API flush pending writes before stopping its dependencies.
shutdown() {
  trap - EXIT INT TERM
  for pid in "${edge:-}" "${web:-}" "${api:-}" "${redis:-}" "${db:-}"; do
    [[ -n $pid ]] || continue
    kill -TERM "$pid" 2>/dev/null || true
    wait "$pid" 2>/dev/null || true
  done
}
trap shutdown EXIT
trap 'exit 0' TERM INT

postgres -D /home/node/pg -k "$sockets" -c listen_addresses="" -c shared_buffers=16MB \
  -c max_connections=20 -c work_mem=1MB -c jit=off &
db=$!
redis-server --port 0 --unixsocket "$REDIS_SOCKET_PATH" --unixsocketperm 600 --save '' --appendonly no --maxmemory 24mb --dir /tmp &
redis=$!
HOSTNAME=127.0.0.1 PORT=3000 node --max-old-space-size=120 web/apps/web/server.js &
web=$!

for attempt in {1..60}; do
  if pg_isready -q -h "$sockets" -U workspace -d workspace && redis-cli -s "$REDIS_SOCKET_PATH" ping | grep -q PONG; then
    break
  fi
  if ((attempt == 60)); then echo "Datastores unavailable" >&2; exit 1; fi
  sleep 0.25
done
HOST=127.0.0.1 PORT=4000 node --max-old-space-size=144 apps/server/dist/index.js &
api=$!

# Do not expose a half-started instance. Keep all internal ports on loopback.
for url in http://127.0.0.1:4000/ready http://127.0.0.1:3000/; do
  curl -fsS --max-time 10 --retry 90 --retry-delay 1 --retry-all-errors \
    --retry-max-time 90 --output /dev/null "$url" 2>/tmp/ready-error || {
      cat /tmp/ready-error >&2
      exit 1
    }
done
sed "s/@PORT@/$port/" deploy/nginx.conf > /tmp/demo-nginx.conf
nginx -c /tmp/demo-nginx.conf -g 'daemon off;' &
edge=$!
# Any essential process exiting should cause a clean instance replacement.
wait -n
exit 1
