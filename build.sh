#!/bin/sh
# Bundles src/ into game.js. Needs esbuild and three (npm i esbuild three@0.187.0) in NODE_DIR.
set -e
NODE_DIR=${NODE_DIR:-/tmp/bw}
cd "$(dirname "$0")"
NODE_PATH="$NODE_DIR/node_modules" "$NODE_DIR/node_modules/.bin/esbuild" src/main.js --bundle --format=esm --minify --target=es2020 \
 --outfile=game.js --log-level=warning
ls -la game.js
