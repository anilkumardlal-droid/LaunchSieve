#!/bin/sh
set -eu
cd "$(dirname "$0")"
if [ ! -f build/desk.html ]; then
  npm ci --ignore-scripts
  npm run build
fi
if [ -z "${CHROME_PATH:-}" ]; then
  node node_modules/playwright-core/cli.js install chromium --only-shell
fi
exec node build/cli.js dashboard
