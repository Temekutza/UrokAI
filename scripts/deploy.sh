#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
RUN="$ROOT/.run"
mkdir -p "$RUN"
export PATH="${HOME}/.local/bin:${PATH}"
export UV_CACHE_DIR="${HOME}/.cache/uv"
export AI_PROVIDER=ollama
export OLLAMA_BASE_URL=http://127.0.0.1:11435
export OLLAMA_MODEL="${OLLAMA_MODEL:-intime-qwen3-32b:latest}"
if [[ -f "$ROOT/ai/.env" ]]; then
  set -a
  # shellcheck disable=SC1091
  source "$ROOT/ai/.env"
  set +a
fi

wait_health() {
  local url="$1"
  for _ in $(seq 1 50); do
    if curl -fsS "$url" >/dev/null 2>&1; then
      return 0
    fi
    sleep 0.2
  done
  echo "не дождались $url" >&2
  return 1
}

start_service() {
  local name="$1"
  local dir="$2"
  local health="$3"
  shift 3
  if [[ "$name" == "ai" ]]; then
    local current
    current="$(curl -fsS "$health" 2>/dev/null || true)"
    if [[ "$current" == *'"provider":"ollama"'* ]]; then
      echo "$name уже отвечает моделью"
      return 0
    fi
    if [[ -f "$RUN/$name.pid" ]]; then
      kill "$(cat "$RUN/$name.pid")" >/dev/null 2>&1 || true
      rm -f "$RUN/$name.pid"
    fi
  elif curl -fsS "$health" >/dev/null 2>&1; then
    echo "$name уже отвечает"
    return 0
  fi
  (
    cd "$dir"
    nohup "$@" >"$RUN/$name.log" 2>&1 &
    echo $! >"$RUN/$name.pid"
  )
  wait_health "$health"
  echo "$name запущен"
}

echo "зависимости AI и backend"
(cd "$ROOT/ai" && uv sync)
(cd "$ROOT/backend" && uv sync)

start_service ai "$ROOT/ai" "http://127.0.0.1:8100/health" \
  uv run uvicorn main:app --app-dir src --host 127.0.0.1 --port 8100
start_service backend "$ROOT/backend" "http://127.0.0.1:8001/health" \
  uv run uvicorn main:app --app-dir src --host 0.0.0.0 --port 8001

echo "frontend на :8080, /api уходит на backend"
if docker compose version >/dev/null 2>&1; then
  docker compose -f "$ROOT/frontend/compose.yaml" up -d --build
else
  docker-compose -f "$ROOT/frontend/compose.yaml" up -d --build
fi

echo "локально: web http://127.0.0.1:8080  backend http://127.0.0.1:8001  ai http://127.0.0.1:8100"
