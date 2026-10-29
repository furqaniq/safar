#!/usr/bin/env bash
# Publishes the local backend at your fixed ngrok address. The address never
# changes, so the frontend is only redeployed when Vercel points elsewhere.
set -euo pipefail
cd "$(dirname "$0")/../.."
set -a; . ./.env; set +a

PROJECT=prj_ERXyOUJIg9SugFFtTCyhKGOepIdz
TEAM=team_GrukwVu1CqHKQ6cvKDRW2qzX
REPO_ID=1435996192
ACCOUNT=vercel-relink
url="https://${NGROK_DOMAIN#https://}"
compose() { docker compose -f docker-compose.yml -f docker-compose.ngrok.yml "$@"; }

echo "Stopping the Cloudflare tunnel if it is running…"
docker compose -f docker-compose.yml -f docker-compose.tunnel.yml stop tunnel >/dev/null 2>&1 || true

echo "Starting the backend (cloud databases) and ngrok…"
compose up -d --build backend ngrok

echo "Waiting for the backend at $url…"
for _ in $(seq 1 40); do
  curl -sf -H 'ngrok-skip-browser-warning: 1' "$url/health" >/dev/null && break
  sleep 3
done
curl -sf -H 'ngrok-skip-browser-warning: 1' "$url/health" >/dev/null || { echo "Backend not reachable at $url/health. Check: docker compose logs ngrok"; exit 1; }

current=$(composio proxy "https://api.vercel.com/v9/projects/$PROJECT/env?decrypt=true&teamId=$TEAM" \
  --toolkit vercel --account "$ACCOUNT" 2>/dev/null |
  python3 -c "import json,sys,re; t=sys.stdin.read(); m=re.search(r'\"key\":\s*\"NEXT_PUBLIC_API_URL\"[^}]*?\"value\":\s*\"([^\"]*)\"', t); print(m.group(1) if m else '')" || true)
if [ "$current" = "$url" ] && [ "${1:-}" != "--redeploy" ]; then
  echo "Vercel already points at $url. Nothing to redeploy."
  echo "Live: https://safar-kero.vercel.app  (backend: $url)"
  exit 0
fi

echo "Pointing Vercel at $url…"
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
