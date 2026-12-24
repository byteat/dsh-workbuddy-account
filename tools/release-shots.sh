#!/usr/bin/env bash
# Render 4 real 1.0.1 component screenshots into docs/assets/.
# Usage: bash tools/release-shots.sh
set -eu
cd "$(dirname "$0")/.."
ROOT="$PWD"
OUT="/tmp/wb-release-shots"
CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
ELECTRON_RUN_AS_NODE=1 "$DSH_NODE_EXECUTABLE" ./node_modules/vitest/vitest.mjs run --config tools/release-shots.config.ts >/dev/null

for name in usage-card account-pool composer-credits model-picker; do
  case "$name" in
    usage-card) size="1080,1280" ;;
    account-pool) size="1000,1000" ;;
    composer-credits) size="560,480" ;;
    model-picker) size="1000,700" ;;
  esac
  "$CHROME" --headless=new --hide-scrollbars --force-device-scale-factor=1 \
    --window-size="$size" \
    --screenshot="$ROOT/docs/assets/dsh-workbuddy-account-${name}.png" \
    "file://$OUT/${name}.html" >/dev/null 2>&1
  echo "wrote docs/assets/dsh-workbuddy-account-${name}.png"
done
