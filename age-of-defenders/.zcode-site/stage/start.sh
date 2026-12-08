#!/usr/bin/env bash
# ZCode Sites start.sh for a static site. Copy static-server.mjs next to this file.
# Runs in the foreground on 0.0.0.0:3000 (the runtime ignores the shebang and runs `bash start.sh`).
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"

# Directory holding index.html, relative to this file.
SITE_DIR=dist
# Multi-page static export of Next.js (trailingSlash): unknown paths return 404 / 404.html.
export SPA_FALLBACK=0

export PORT="${PORT:-3000}"
exec node static-server.mjs "$SITE_DIR"
