#!/usr/bin/env bash
# بيعمل ملف zip للمدربين من الإكستنشن: bash scripts/package.sh  →  dist/Saber-Recorder-<version>.zip
set -euo pipefail
cd "$(dirname "$0")/.."
VERSION="$(node -p "require('./manifest.json').version")"
OUT="dist/Saber-Recorder-$VERSION.zip"
TMP="$(mktemp -d)"
mkdir -p "$TMP/Saber Recorder" dist
cp -r manifest.json config.js background.js popup.html popup.js recorder.html recorder.js styles.css theme.js assets icons lib "$TMP/Saber Recorder/"
cp "docs/INSTALL-AR.txt" "$TMP/Saber Recorder/INSTALL-AR.txt"
rm -f "$OUT"
if command -v zip >/dev/null; then
  ( cd "$TMP" && zip -qr - "Saber Recorder" ) > "$OUT"
else
  python3 -c "import shutil,sys; shutil.make_archive(sys.argv[1], 'zip', sys.argv[2], 'Saber Recorder')" "${OUT%.zip}" "$TMP"
fi
rm -rf "$TMP"
echo "✓ $OUT"
