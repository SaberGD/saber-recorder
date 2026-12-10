#!/usr/bin/env bash
# Chrome Web Store zip: bash scripts/package-store.sh  ->  dist/Saber-Recorder-store-<version>.zip
# The Store refuses the "key" field and wants manifest.json at the zip root.
set -euo pipefail
cd "$(dirname "$0")/.."
VERSION="$(node -p "require('./manifest.json').version")"
OUT="dist/Saber-Recorder-store-$VERSION.zip"
TMP="$(mktemp -d)"
mkdir -p dist
cp -r config.js background.js popup.html popup.js recorder.html recorder.js styles.css theme.js assets icons lib "$TMP/"
node -e "const m=require('./manifest.json'); delete m.key; require('fs').writeFileSync(process.argv[1], JSON.stringify(m, null, 2) + '\n')" "$TMP/manifest.json"
rm -f "$OUT"
python3 -c "import shutil,sys; shutil.make_archive(sys.argv[1], 'zip', sys.argv[2])" "${OUT%.zip}" "$TMP"
rm -rf "$TMP"
echo "✓ $OUT"
