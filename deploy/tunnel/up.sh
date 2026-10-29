#!/usr/bin/env bash
# Publishes the local backend through a Cloudflare quick tunnel and points the
# Vercel frontend at it. Run again after every restart: the tunnel address changes.
set -euo pipefail
cd "$(dirname "$0")/../.."

PROJECT=prj_ERXyOUJIg9SugFFtTCyhKGOepIdz
TEAM=team_GrukwVu1CqHKQ6cvKDRW2qzX
REPO_ID=1435996192
ACCOUNT=vercel-relink
compose() { docker compose -f docker-compose.yml -f docker-compose.tunnel.yml "$@"; }

echo "Starting the backend (cloud databases) and the tunnel…"
compose up -d --build backend
compose up -d --force-recreate tunnel

echo "Waiting for the tunnel address…"
url=""
for _ in $(seq 1 60); do
  url=$(compose logs tunnel 2>&1 | grep -o 'https://[a-z0-9-]*\.trycloudflare\.com' | grep -v '//api\.' | tail -1 || true)
  [ -n "$url" ] && break
  sleep 2
done
[ -n "$url" ] || { echo "No tunnel address after 2 minutes. Check: docker compose logs tunnel"; exit 1; }
echo "Tunnel: $url"

echo "Waiting for the backend to answer through the tunnel…"
for _ in $(seq 1 60); do
  curl -sf "$url/health" >/dev/null && break
  sleep 3
done
curl -sf "$url/health" >/dev/null || { echo "Backend not reachable at $url/health"; exit 1; }

echo "Pointing Vercel at the tunnel…"
composio proxy "https://api.vercel.com/v10/projects/$PROJECT/env?upsert=true&teamId=$TEAM" \
  --toolkit vercel --account "$ACCOUNT" -X POST -H 'content-type: application/json' \
  -d "{\"key\":\"NEXT_PUBLIC_API_URL\",\"value\":\"$url\",\"type\":\"plain\",\"target\":[\"production\",\"preview\"]}" >/dev/null

echo "Redeploying the frontend (the API address is built into the page)…"
deploy=$(composio execute VERCEL_CREATE_NEW_DEPLOYMENT --account "$ACCOUNT" -d "{
  \"name\": \"safar\", \"project\": \"$PROJECT\", \"target\": \"production\", \"teamId\": \"$TEAM\",
  \"gitSource\": {\"type\": \"github\", \"repoId\": \"$REPO_ID\", \"ref\": \"main\"}}" |
  python3 -c "import json,sys; print(json.load(sys.stdin)['data']['id'])")

state=""
for _ in $(seq 1 60); do
  state=$(composio execute VERCEL_GET_DEPLOYMENT --account "$ACCOUNT" -d "{\"idOrUrl\":\"$deploy\",\"teamId\":\"$TEAM\"}" |
    python3 -c "import json,sys; print(json.load(sys.stdin)['data'].get('readyState'))")
  case "$state" in READY|ERROR|CANCELED) break ;; esac
  sleep 10
done
echo "Frontend deployment: $state"
[ "$state" = READY ] || exit 1
echo
echo "Live: https://safar-kero.vercel.app  (backend: $url)"
