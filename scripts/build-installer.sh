#!/usr/bin/env bash
# Sestaví instalátor z dist/win-unpacked (po `npm run pack:win`) pomocí NSIS makensis.
# Na Windows: nainstaluj NSIS a spusť makensis se stejnými parametry.
set -euo pipefail
cd "$(dirname "$0")/.."
VERSION=$(node -p "require('./package.json').version")
MAKENSIS=${MAKENSIS:-$(command -v makensis || ls ~/.cache/electron-builder/nsis-*/nsis-*/linux/makensis | head -1)}
NSISDIR=$(dirname "$(dirname "$MAKENSIS")")
chmod +x "$MAKENSIS"
cd build
NSISDIR="$NSISDIR" "$MAKENSIS" -V2 -DVERSION="$VERSION" installer.nsi
ls -la ../dist/termchat-Setup-"$VERSION".exe
