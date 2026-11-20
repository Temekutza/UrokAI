#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
export PATH="${HOME}/.local/bin:${PATH}"
export UV_CACHE_DIR="${HOME}/.cache/uv"
(cd "$ROOT/ai" && uv run pytest)
(cd "$ROOT/backend" && uv run pytest)
(cd "$ROOT/frontend" && npm run typecheck)
echo "ok  ai backend web"
