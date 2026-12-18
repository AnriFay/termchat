#!/usr/bin/env bash
# Přenosná verze: dist/win-unpacked → dist/termchat-<verze>-win-x64.zip (se složkou termchat uvnitř)
set -euo pipefail
cd "$(dirname "$0")/../dist"
VERSION=$(node -p "require('../package.json').version")
rm -rf termchat "termchat-$VERSION-win-x64.zip"
cp -r win-unpacked termchat
zip -qr -9 "termchat-$VERSION-win-x64.zip" termchat
rm -rf termchat
ls -la "termchat-$VERSION-win-x64.zip"
