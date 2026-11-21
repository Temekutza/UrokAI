#!/usr/bin/env bash
set -euo pipefail

check() {
  local name="$1"
  local url="$2"
  if curl -fsS "$url" >/dev/null; then
    echo "ok  $name  $url"
  else
    echo "fail  $name  $url" >&2
    return 1
  fi
}

check ai "http://127.0.0.1:8100/health"
check backend "http://127.0.0.1:8001/health"
check web "http://127.0.0.1:8080/"

ai_health="$(curl -fsS http://127.0.0.1:8100/health)"
python3 -c '
import json, sys
data = json.loads(sys.argv[1])
vision = data.get("nodes", {}).get("vision", {})
assert vision.get("operational") is True, "vision pipeline is not operational"
' "$ai_health"
echo "ok  vision  primary-or-fallback operational"

body="$(curl -fsS -H 'Content-Type: application/json' \
  -d '{"prompt":"Создай вопросы по теме «Дроби»"}' \
  http://127.0.0.1:8001/assistant)"
python3 -c 'import json,sys; data=json.loads(sys.argv[1]); assert data["items"]' "$body"
echo "ok  assistant  http://127.0.0.1:8001/assistant"

web_body="$(curl -fsS -H 'Content-Type: application/json' \
  -d '{"prompt":"Создай вопросы по теме «Дроби»"}' \
  http://127.0.0.1:8080/api/assistant)"
python3 -c 'import json,sys; data=json.loads(sys.argv[1]); assert data["title"]' "$web_body"
echo "ok  web-api  http://127.0.0.1:8080/api/assistant"
